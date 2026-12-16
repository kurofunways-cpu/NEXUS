// ==UserScript==
// @name         NEXUS for Sploop.io
// @namespace    sploop.local.aio
// @version      3.9.171
// @description  Custom skins, community skin sharing, a redesigned HUD, custom keybinds and mobile controls.
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @grant        none
// @updateURL    https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.meta.js
// @downloadURL  https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js
// @run-at       document-start
// ==/UserScript==
(() => {
    'use strict';
    const NX_VERSION='3.9.171';
    const KEY = 'SploopAIO.v3';
    // Claim this document before migrations, socket hooks, input handlers or timers.
    // Older Sploop.io All-in-One builds only marked their two canvas hooks.
    const nxInstanceKey=Symbol.for('sploop.local.aio.instance');
    const nxCanvasProto=window.CanvasRenderingContext2D?.prototype;
    if(document[nxInstanceKey]||(nxCanvasProto?.__nxSlateInstalled===true&&nxCanvasProto.__nxLocalSpinInstalled===true)){
        nxDuplicateInstall();
        return;
    }
    document[nxInstanceKey]=NX_VERSION;
    function nxDuplicateInstall(){
        const warned=Symbol.for('sploop.local.aio.duplicate');
        if(document[warned])return;
        document[warned]=true;
        function show(){
            if(!document.body||document.getElementById('nx-duplicate-install'))return;
            const prefs=read(KEY);
            const pt=/^pt\b/i.test(prefs.hudLanguage||prefs.nexusWelcomeLanguage||navigator.language);
            const note=document.createElement('aside'),close=document.createElement('button');
            note.id='nx-duplicate-install';
            note.setAttribute('role','alert');
            note.style.cssText='position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:12px;width:min(470px,94vw);box-sizing:border-box;padding:12px 14px;border:1px solid #ffc361;border-radius:12px;background:#202931;color:#fff;font:14px/1.45 system-ui;text-align:left;pointer-events:auto';
            note.textContent=pt
                ?'NEXUS duplicado. No Tampermonkey, desative “Sploop.io All-in-One” se aparecer. Deixe ativa só a versão mais recente de “NEXUS for Sploop.io” e recarregue a página.'
                :'Duplicate NEXUS scripts. In Tampermonkey, disable “Sploop.io All-in-One” if listed. Keep only the latest “NEXUS for Sploop.io” enabled and reload this page.';
            close.type='button';
            close.textContent='×';
            close.setAttribute('aria-label',pt?'Fechar':'Close');
            close.style.cssText='flex:none;width:44px;height:44px;border:0;border-radius:8px;background:#354550;color:white;font:24px system-ui;cursor:pointer';
            close.addEventListener('click',event=>{event.stopPropagation();note.remove();});
            note.append(close);
            document.body.append(note);
        }
        if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
    }
    const POWERMILL = 19;
    const get = id => document.getElementById(id);
    function read(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
    const nxObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    const stored = nxObject(read(KEY));
    if(stored.native)stored.native=nxObject(stored.native);
    if(stored.collapsed)stored.collapsed=nxObject(stored.collapsed);
    // Capture pre-game storage, before the native app creates its defaults.
    const nxGlobalOriginalNative={...read('SploopSavedSettings'),...(stored.native||{})};
    const nxGlobalOriginalKeys=read('keybinds');
    const cfg = {
        hudLanguage:null, rememberUpgrades:false, upgradeDelayMs:500, upgradeOnlyClear:false, showUpgradeHudButton:true, upgradeProfiles:{}, autoPowerMill: false, pauseForPlayers: true, showPlayerArrow: true, serverLock: true, homeTheme: true, gameTheme: true, hatShopTransparent: false, autoBuyHats: false, musicPlaylist:'PLBVbqGm8XQIg', visualRank:-1, winterHatSkin: 'original', hatSkinFavorites:[], hatSkinsForOthers:{}, hatSkinSource:'all', cleanMenu: true, topNavigation: true, nexusPeers:true, showNexusPeerArrows:true, nexusRelay:'', nexusPublicConsent:false, nexusBackground:false, nexusDefaultOffered:false, showLogo: false, showExtras: false, liveServers: true, preferFrankfurt: true, preferredServerMode:'sandbox', preferredServerRegion:'EU', slateTab: 'automation', menuKey: 'KeyP', millKey: 'KeyM', settingsKey: 'Escape',
        ...JSON.parse(JSON.stringify(stored)), collapsed: {...(stored.collapsed||{})},
        native: stored.native || nxObject(read('SploopSavedSettings'))
    };
    // Default both switches on after the first explicit sharing decision.
    // Existing choices, including an explicit opt-out, take precedence.
    if(stored.nexusDefaultOffered===undefined&&Object.prototype.hasOwnProperty.call(stored,'nexusPeers'))cfg.nexusDefaultOffered=true;
    if(cfg.nexusPublicConsent!==true)cfg.nexusPeers=false;
    delete cfg.nexusRoom;
    delete cfg.winterHatForOthers;
    delete cfg.katanaJackpoint;
    if(!['sandbox','classic','event'].includes(cfg.preferredServerMode))cfg.preferredServerMode='sandbox';
    if(!['EU','USA','AS','any'].includes(cfg.preferredServerRegion))cfg.preferredServerRegion='EU';
    // Retire individual shortcut settings; preserve the rest of the saved configuration.
    for(const key of ['showProfile','showShop','showSkins','showRanking','showQuests'])delete cfg[key];
    // Migrate old localized group keys without changing any saved preferences.
    for(const [oldKey,newKey] of [['Autom\u0061\u00e7\u00e3o','Automation'],['Atalhos\u0020personalizados','Custom keybinds']]){
        if(Object.prototype.hasOwnProperty.call(cfg.collapsed,oldKey)){
            if(!Object.prototype.hasOwnProperty.call(cfg.collapsed,newKey))cfg.collapsed[newKey]=cfg.collapsed[oldKey];
            delete cfg.collapsed[oldKey];
        }
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} }
    const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const editing = () => document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]');
    const keys = new Set();
    let ws = null, alive = false, power = false, movement = 0;
    let myId = null, nearby = null, lastPlayerTick = 0, playerDirections = [];
    let playerArrows = new Map(), clearSince = null, hadPlayers = false;
    let heldItem = null, manualSelection = null, snapshot = 0, lastPlacedSnapshot = -1;
    let aim = null, serverAim = null, wood = null, stone = null, attacking = false, autoAttacking = false;
    let creatorDirectionState=null,creatorDirectionNativeSync=false;
    const creatorDirectionPointer={};
    let millJob = null, inventory = [], restorePending = null;
    let manualUntil=0, batchPending=null, millFailures=0, retryAt=0, millCount=null, counterSignature=null, lastAttemptMove=0, restoreFault=false;
    const MILL_LIMIT=8, MANUAL_QUIET=300, MILL_ACK_QUIET=30, MILL_ACK_TIMEOUT=150;
    let millLastPosition=null,millLastTry=null,millTravel=null,millEstimate=0,millResourceAt=0;
    const effectiveMillCount=()=>millCount===null?millEstimate:Math.max(millCount,millEstimate);
    let opened = false, gearStyle = null, capture = null;
    const moveKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
    const stop = () => { keys.clear(); movement = 0; foodKeyDown=false;qOneDown=false; stopHoldOne(); };
    const NativeWebSocket=window.WebSocket;
    const originalSend = WebSocket.prototype.send;
    const originalClose=WebSocket.prototype.close,originalAlert=window.alert;
    // Only acknowledge the exact generic notice during a verified normal,
    // locally initiated server handover. Preserve all native close handlers.
    const switchSockets=new WeakSet(),switchClose=new WeakMap(),switchNotices=new WeakSet();
    let switchIntentUntil=-Infinity;
    const switchStats={cleanSwitchNotices:0,lastClose:null,events:[],stalePackets:0,duplicateSpawn:0,notices:0};
    const nxGameLinks=new Set(),nxGameLinkInfo=new WeakMap();
    let nxLastLinkChange=-Infinity,nxLastSwitchRequest=-Infinity,nxLinkSerial=0,nxActiveSerial=0;
    function nxConnectionEvent(type,detail={}){
        switchStats.events.push({type,at:Date.now(),...detail});
        if(switchStats.events.length>24)switchStats.events.shift();
    }
    function nxConnectionBusy(now=performance.now()){
        for(const socket of nxGameLinks)if(socket.readyState===0||socket.readyState===2)return true;
        return now-nxLastLinkChange<1500||now-nxLastSwitchRequest<2200;
    }
    function nxCanReceive(socket,serial,activeSerial){
        return socket.readyState===1&&(!serial||serial>=activeSerial);
    }
    function nxExpectedClose(mark,event,now){
        return !!mark&&now>=mark.at&&now-mark.at<=10000&&event.wasClean===true&&event.code===1000&&!event.reason;
    }
    function isGameSocket(socket){
        try{const u=new URL(socket.url);return u.protocol==='wss:'&&(u.hostname==='sploop.io'||u.hostname.endsWith('.sploop.io'));}catch{return false;}
    }
    function noteServerSwitch(){const now=performance.now();switchIntentUntil=now+2000;nxLastSwitchRequest=now;nxConnectionEvent('local-switch');}
    function trackSwitchSocket(socket){
        if(!isGameSocket(socket)||switchSockets.has(socket))return;
        switchSockets.add(socket);
        nxGameLinks.add(socket);
        const info={serial:++nxLinkSerial,created:performance.now(),spawn:null};
        nxGameLinkInfo.set(socket,info);nxLastLinkChange=performance.now();
        nxConnectionEvent('socket-created',{serial:info.serial});
        socket.addEventListener('open',()=>{nxLastLinkChange=performance.now();nxConnectionEvent('socket-open',{serial:info.serial});});
        socket.addEventListener('close',event=>{
            const marked=switchClose.get(socket);switchClose.delete(socket);
            const expected=nxExpectedClose(marked,event,performance.now());
            nxGameLinks.delete(socket);nxLastLinkChange=performance.now();
            switchStats.lastClose={code:event.code,clean:event.wasClean===true,intentional:expected,hasReason:!!event.reason,serial:info.serial,online:navigator.onLine,wasPlaying:socket===ws&&alive,buffered:socket.bufferedAmount};
            nxConnectionEvent('socket-close',switchStats.lastClose);
            if(expected)switchNotices.add(event);
        });
        socket.addEventListener('error',()=>{switchClose.delete(socket);nxConnectionEvent('socket-error',{serial:info.serial,online:navigator.onLine});});
    }
    WebSocket.prototype.close=function(...args){
        if(switchSockets.has(this)&&performance.now()<=switchIntentUntil&&this.readyState===1&&(args[0]===undefined||args[0]===1000)&&!args[1]){
            switchClose.set(this,{at:performance.now()});
        }
        try{return originalClose.apply(this,args);}catch(e){switchClose.delete(this);throw e;}
    };
    // An older copy injected second ignores the marker. Warn only for another
    // instance of this exact wrapper, leaving other scripts' hooks untouched.
    const nxOwnClose=WebSocket.prototype.close;
    function nxCheckLegacyInstall(){
        const current=window.WebSocket?.prototype?.close;
        if(current!==nxOwnClose&&typeof current==='function'&&
           Function.prototype.toString.call(current)===Function.prototype.toString.call(nxOwnClose))nxDuplicateInstall();
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',nxCheckLegacyInstall,{once:true});
    if(document.readyState==='complete')setTimeout(nxCheckLegacyInstall,0);
    else window.addEventListener('load',nxCheckLegacyInstall,{once:true});
    function isGenericDisconnectNotice(message){
        return typeof message==='string'&&/^Your internet has disconnected, you have been banned or kicked, or an? error has occurred[.!]?$/i.test(message.trim().replace(/\s+/g,' '));
    }
    window.alert=function(message){
        // Chromium exposes the currently dispatched native event. If absent
        // (including async alerts), leave the original dialog untouched.
        const event=window.event;
        if(event&&event.type==='close'&&switchNotices.has(event)&&isGenericDisconnectNotice(message)){
            switchNotices.delete(event);switchStats.cleanSwitchNotices++;
            console.info('[NEXUS] Expected normal server-switch close; generic notice acknowledged.');
            return;
        }
        if(isGenericDisconnectNotice(message)){switchStats.notices++;nxConnectionEvent('native-disconnect-notice',{online:navigator.onLine,event:event?.type||null});}
        return originalAlert.apply(window,arguments);
    };
    const bound = new WeakSet();
    const bytes = data => data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer,data.byteOffset,data.byteLength) : null;
    function send(...data) { if (ws?.readyState === 1) originalSend.call(ws, new Uint8Array(data)); }

    // Opt-in server-wide in-game coordinate sharing. No player keys, nicknames
    // or credentials are sent. Participants must use the same relay.
    let ownPosition=null, ownSpawnNickname='', ownNameplateState=null, peerSocket=null, peerKey='', peerEpoch=0, peerConnectPending=false;
    let peerRetryAt=0, peerLastSent=0, peerStatus='Disabled',peerRelayGear=false,peerRelayRank=false,peerRelayArrowVisibility=false,peerHelloAt=-Infinity;
    let peerRoomTag='', peerSent=0, peerReceived=0, peerAccepted=0, peerRoomCount=null, peerLastAck=0;
    const nexusPeers=new Map(), nexusArrows=new Map();
    let peerRelayAccounts=false,peerAccountAt=-Infinity,peerAccountBound=false;
    const peerPlayerNames=new WeakMap();
    let peerHatList=null,peerHatListText='',peerHatDrag=null;
    function peerHatClamp(x,y,w,h,vw,vh){
        const maxX=Math.max(0,vw-w-4),maxY=Math.max(0,vh-h-4);
        return {x:Math.round(Math.max(0,Math.min(maxX,Number.isFinite(x)?x:6))),y:Math.round(Math.max(0,Math.min(maxY,Number.isFinite(y)?y:30)))};
    }
    function positionPeerHatList(){
        if(!peerHatList||peerHatList.hidden)return;
        const rect=peerHatList.getBoundingClientRect(),p=peerHatClamp(cfg.peerHatPosition?.x,cfg.peerHatPosition?.y,rect.width,rect.height,window.innerWidth,window.innerHeight);
        peerHatList.style.left=p.x+'px';peerHatList.style.top=p.y+'px';
    }
    function finishPeerHatDrag(){
        const drag=peerHatDrag;if(!drag)return;
        peerHatDrag=null;
        if(peerHatList){
            peerHatList.style.cursor='grab';
            try{if(peerHatList.hasPointerCapture(drag.id))peerHatList.releasePointerCapture(drag.id);}catch{}
        }
        if(drag.moved)save();
    }
    function installPeerHatDrag(el){
        const swallow=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
        const inside=e=>e.target===el||el.contains(e.target);
        // Capture at window level so dragging remains responsive outside the
        // panel, even if setPointerCapture fails or the native game uses
        // delegated mouse listeners.
        const begin=e=>{
            if(!el.isConnected||el.hidden||!inside(e))return;
            swallow(e);
            if(e.button!==0||peerHatDrag)return;
            const r=el.getBoundingClientRect();
            peerHatDrag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false};
            try{el.setPointerCapture(e.pointerId);}catch{}
            el.style.cursor='grabbing';
        };
        const move=e=>{
            if(peerHatDrag?.id!==e.pointerId)return;
            swallow(e);
            if(e.pointerType==='mouse'&&e.buttons===0){finishPeerHatDrag();return;}
            const r=el.getBoundingClientRect(),p=peerHatClamp(e.clientX-peerHatDrag.dx,e.clientY-peerHatDrag.dy,r.width,r.height,window.innerWidth,window.innerHeight);
            cfg.peerHatPosition=p;peerHatDrag.moved=true;
            el.style.left=p.x+'px';el.style.top=p.y+'px';
        };
        const end=e=>{
            if(peerHatDrag?.id!==e.pointerId)return;
            swallow(e);finishPeerHatDrag();
        };
        const blockMouse=e=>{if(peerHatDrag||(!el.hidden&&inside(e)))swallow(e);};
        const reset=e=>{
            if(el.hidden||!inside(e))return;
            swallow(e);finishPeerHatDrag();delete cfg.peerHatPosition;save();positionPeerHatList();
        };
        window.addEventListener('pointerdown',begin,true);
        window.addEventListener('pointermove',move,true);
        window.addEventListener('pointerup',end,true);
        window.addEventListener('pointercancel',end,true);
        el.addEventListener('lostpointercapture',end);
        for(const event of ['mousedown','mousemove','mouseup','click','contextmenu'])window.addEventListener(event,blockMouse,true);
        window.addEventListener('dblclick',reset,true);
        window.addEventListener('resize',()=>{if(!peerHatDrag)positionPeerHatList();});
        window.addEventListener('blur',finishPeerHatDrag);
    }
    const PEER_HAT_DISTANCE=280;
    // Socket-local clan owner table: Murka, Sploop.io Socket API (MIT), GreasyFork 550560.
    const nxRankClanOwners=new WeakMap();
    function nxRankObserveClan(socket,m,binary=false){
        if(!socket||!m?.length)return;
        const byte=v=>Number.isInteger(v)&&v>=0&&v<=255;
        if(!binary){
            if(m[0]!==33||!Array.isArray(m[4]))return;
            const owners=new Map();
            for(const row of m[4])if(Array.isArray(row)&&row.length>=3&&byte(row[0])&&row[0]>0&&byte(row[1])&&typeof row[2]==='string')owners.set(row[0],row[1]);
            nxRankClanOwners.set(socket,owners);return;
        }
        if(!(m[0]===4&&m.length>=4||m[0]===1&&m.length===2))return;
        let owners=nxRankClanOwners.get(socket);
        if(!owners){owners=new Map();nxRankClanOwners.set(socket,owners);}
        if(m[0]===4&&byte(m[1])&&m[1]>0&&byte(m[2]))owners.set(m[1],m[2]);
        else if(m[0]===1)owners.delete(m[1]);
    }
    function nxRankIsClanOwner(p,socket){
        return !!(p&&Number.isInteger(p.clanId)&&p.clanId>0&&Number.isInteger(p.globalId)&&nxRankClanOwners.get(socket)?.get(p.clanId)===p.globalId);
    }
    function rememberPeerPlayerNames(socket,m){
        if(!isGameSocket(socket)||(m[0]!==32&&m[0]!==33))return;
        let names=peerPlayerNames.get(socket);
        if(!names){names=new Map();peerPlayerNames.set(socket,names);}
        if(m[0]===33){if(!Array.isArray(m[3]))return;names.clear();}
        const rows=m[0]===32?[[m[1],m[2]]]:m[3];
        for(const row of rows){
            if(!Array.isArray(row)||!Number.isInteger(row[0])||row[0]<0||row[0]>255)continue;
            if(typeof row[1]!=='string'){names.delete(row[0]);continue;}
            const name=row[1].replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,40);
            if(name)names.set(row[0],name);else names.delete(row[0]);
        }
    }
    // Winter is equipment 12 in the current game, skin family 14 in
    // NEXUS. Keep a confirmed per-connection ID authoritative for visuals.
    // Purchase decisions still require independent confirmation.
    function nxVisualHat(id){
        const known=ws&&hatSessions.get(ws)?.winterId;
        return id===(known||12)?14:id;
    }
    function peerRealHatName(id){
        if(id===0)return 'No Hat';
        if(id>=1&&id<=11)return HAT_BUY_CATALOG[id-1][0];
        const session=ws&&hatSessions.get(ws),winter=session&&confirmedWinterHatId(session,hatBuyList(get('hat_menu_content')));
        if((winter!=null&&id===winter)||nxVisualHat(id)===14)return 'Winter Hat';
        if(id===13)return "Pumpking's Curse";
        return 'Hat #'+id;
    }
    function peerHatRows(targets,peers,names,now,self){
        const matches=matchNexusPlayers(targets,peers,now,self);
        return [...matches].filter(([key,t])=>validGamePlayerId(peers.get(key)?.gameId)&&t.id!==self&&t.distance<=PEER_HAT_DISTANCE&&names?.has(t.globalId))
            .map(([,t])=>({name:names.get(t.globalId),hat:peerRealHatName(t.hat),distance:t.distance}))
            .sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name));
    }
    function clearPeerHatList(){
        finishPeerHatDrag();
        if(peerHatList){peerHatList.hidden=true;peerHatList.textContent='';}
        peerHatListText='';
    }
    function renderPeerHatList(now){
        if(!document.body||blocked()||!peerConfig()||automationBlocked()||peerSocket?.readyState!==1){clearPeerHatList();return;}
        const rows=peerHatRows(playerDirections,nexusPeers,peerPlayerNames.get(ws),now,myId);
        if(!rows.length){if(!peerHatDrag)clearPeerHatList();return;}
        if(!peerHatList?.isConnected){
            peerHatList=document.createElement('div');peerHatList.id='aio-peer-hat-list';
            peerHatList.style.cssText='position:fixed;left:6px;top:30px;z-index:2147483645;pointer-events:auto;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;box-sizing:border-box;min-width:100px;padding:8px 12px;background:rgba(35,45,53,.94);border:1px solid #637681;border-radius:8px;box-shadow:0 3px 12px rgba(0,0,0,.32);color:#fff;font:700 13px/1.45 system-ui,Arial,sans-serif;text-shadow:0 1px 2px #17242c;white-space:pre-line;max-width:min(70vw,420px);max-height:70vh;overflow:hidden;text-overflow:ellipsis;';
            peerHatList.title='Drag to move · Double-click to reset';
            installPeerHatDrag(peerHatList);
            document.body.append(peerHatList);peerHatListText='';
        }
        const value=rows.map(r=>r.name+' — '+r.hat).join('\n');
        if(value!==peerHatListText){peerHatList.textContent=value;peerHatListText=value;}
        peerHatList.hidden=false;
        if(!peerHatDrag)positionPeerHatList();
    }
    const PEER_DIRECTORY='https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/relay/config.json';
    let publishedRelay='', directoryReady=false, directoryBusy=false, directoryNext=0, directoryFailed=false;
    function validRelay(value){
        if(typeof value!=='string'||value.length>512||!value.trim())return '';
        try{
            const u=new URL(value.trim());
            if(u.protocol!=='wss:'||u.username||u.password||u.search||u.hash)return '';
            return u.href.replace(/\/+$/,'');
        }catch{return '';}
    }
    function peerBackgroundAllowed(){return !document.hidden||cfg.nexusBackground===true;}
    function selectedRelay(){
        // Existing installations can retain a locally saved relay until the
        // project owner publishes the common endpoint. New users need no URL.
        return directoryReady?(publishedRelay||validRelay(cfg.nexusRelay)):'';
    }
    async function discoverRelay(now=performance.now()){
        if(!cfg.nexusPeers||!cfg.nexusPublicConsent||!peerBackgroundAllowed()||directoryBusy||now<directoryNext)return;
        directoryBusy=true;
        const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
        try{
            const response=await fetch(PEER_DIRECTORY,{cache:'no-store',credentials:'omit',signal:controller.signal});
            if(!response.ok)throw Error('Relay directory unavailable');
            const data=await response.json();
            if(!data||data.version!==1||!(data.relay===null||validRelay(data.relay)))throw Error('Invalid relay directory');
            publishedRelay=validRelay(data.relay);
            directoryFailed=false;directoryNext=performance.now()+(publishedRelay?300000:60000);
        }catch{
            directoryFailed=true;directoryNext=performance.now()+60000;
        }finally{
            clearTimeout(timeout);directoryReady=true;directoryBusy=false;
        }
    }
    function peerGameKey(){
        try{
            const u=new URL(ws.url);
            if(u.protocol!=='wss:'||(u.hostname!=='sploop.io'&&!u.hostname.endsWith('.sploop.io')))return null;
            return u.host.toLowerCase()+u.pathname;
        }catch{return null;}
    }
    function peerConfig(){
        if(!cfg.nexusPeers||!cfg.nexusPublicConsent||!alive||!ownPosition||performance.now()-lastPlayerTick>1500||!peerBackgroundAllowed()||ws?.readyState!==1)return null;
        const game=peerGameKey();
        if(!game)return null;
        const base=selectedRelay();
        return base?{base,game}:null;
    }
    function clearYellowPeerArrows(){
        for(const a of nexusArrows.values())a.remove();
        nexusArrows.clear();
    }
    function clearPeerArrows(){
        clearYellowPeerArrows();clearPeerHatList();
    }
    function disconnectPeers(){
        peerEpoch++;peerConnectPending=false;
        const s=peerSocket;peerSocket=null;peerKey='';peerLastSent=0;peerRelayGear=false;peerRelayRank=false;peerRelayArrowVisibility=false;peerHelloAt=-Infinity;peerRelayAccounts=false;peerAccountAt=-Infinity;peerAccountBound=false;
        peerRoomTag='';peerSent=peerReceived=peerAccepted=peerLastAck=0;peerRoomCount=null;
        nexusPeers.clear();clearPeerArrows();
        if(s)try{s.close(1000,'Leaving room');}catch{}
    }
    function validPeerPosition(x,y){
        return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<=65535&&y<=65535;
    }
    function validGamePlayerId(id){return Number.isInteger(id)&&id>=0&&id<=65535;}
    function acceptPeerMessage(raw,now){
        if(typeof raw!=='string'||raw.length>512)return;
        let m;try{m=JSON.parse(raw);}catch{return;}
        if(!m||typeof m!=='object')return;
        if(m.t==='status'){
            peerRelayGear=m.gearSkins===1;peerRelayRank=m.rankBadges===1;peerRelayArrowVisibility=m.arrowVisibility===1;
            peerRelayAccounts=m.accounts===1&&nxAccountRelayTrusted();
            if(Number.isInteger(m.count)&&m.count>=1&&m.count<=64&&Number.isInteger(m.accepted)&&m.accepted>=0){peerRoomCount=m.count;peerAccepted=m.accepted;peerLastAck=now;}
            return;
        }
        if(m.t==='account-status'){
            peerAccountBound=peerRelayAccounts&&nxAccountRelayTrusted()&&m.ok===true&&m.accountId===nxAccountSession?.account.id;
            return;
        }
        if(typeof m.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(m.id))return;
        if(m.t==='leave'){nexusPeers.delete(m.id);return;}
        if(m.t!=='position'||!validPeerPosition(m.x,m.y))return;
        if(nexusPeers.size>=64&&!nexusPeers.has(m.id))return;
        const account=peerRelayAccounts&&nxAccountRelayTrusted()&&nxAccountId(m.accountId)&&nxAccountName(m.accountName)?{accountId:m.accountId,accountName:m.accountName}:{};
        nexusPeers.set(m.id,{...account,x:m.x,y:m.y,at:now,gameId:validGamePlayerId(m.gameId)?m.gameId:null,hatSkin:validWinterSkin(m.hatSkin)?m.hatSkin:'original',...nxShopDecode(m.gear),rank:nxRankId(m.rank),showYellow:m.showYellow!==false});peerReceived++;nxRankSchedule();
    }
    async function connectPeers(options,key){
        peerConnectPending=true;
        const epoch=++peerEpoch;
        try{
            // Deterministic public room per game server; no player-specific key.
            const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('nexus-peers-public-v2|'+options.game));
            const room=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
            if(epoch!==peerEpoch||!peerConfig()||peerKey!==key)return;
            peerRoomTag=room.slice(0,8);
            peerSent=peerReceived=peerAccepted=peerLastAck=0;peerRoomCount=null;
            const s=new NativeWebSocket(options.base+'/room/'+room);
            peerSocket=s;peerRelayGear=false;peerRelayRank=false;peerRelayArrowVisibility=false;peerHelloAt=-Infinity;peerRelayAccounts=false;peerAccountAt=-Infinity;peerAccountBound=false;peerStatus='Connecting…';
            s.addEventListener('open',()=>{if(peerSocket===s){peerStatus='Connected';peerLastSent=-Infinity;publishPeerPosition(performance.now());}});
            s.addEventListener('message',e=>{if(peerSocket===s&&peerConfig()){acceptPeerMessage(e.data,performance.now());if(!document.hidden){renderNexusArrows(performance.now());renderPlayerArrow();}}});
            s.addEventListener('close',()=>{if(peerSocket===s){peerSocket=null;peerRelayGear=false;peerRelayRank=false;peerRelayArrowVisibility=false;peerHelloAt=-Infinity;peerRelayAccounts=false;peerAccountAt=-Infinity;peerAccountBound=false;nexusPeers.clear();clearPeerArrows();peerRetryAt=performance.now()+5000;peerStatus='Disconnected · retrying';}});
            s.addEventListener('error',()=>{if(peerSocket===s){peerStatus='Connection failed';try{s.close();}catch{}}});
        }catch{if(epoch===peerEpoch){peerStatus='Connection failed';peerRetryAt=performance.now()+5000;}}
        finally{if(epoch===peerEpoch)peerConnectPending=false;}
    }
    function renderNexusArrows(now){
        for(const [id,p] of nexusPeers)if(now-p.at>3500)nexusPeers.delete(id);
        renderPeerHatList(now);
        if(blocked()||!peerConfig()||!document.body||automationBlocked()){clearPeerArrows();return;}
        if(!cfg.showNexusPeerArrows){clearYellowPeerArrows();return;}
        const active=new Set(),positions=[];
        const matches=matchNexusPlayers(playerDirections,nexusPeers,now,myId);
        for(const [id,p] of nexusPeers){
            if(p.showYellow===false)continue;
            const pos=matches.get(id)||p;
            const dx=pos.x-ownPosition.x,dy=pos.y-ownPosition.y;
            if(dx===0&&dy===0)continue;
            const angle=Math.atan2(dy,dx);
            let radius=105;
            while(positions.some(q=>Math.hypot(q.x-radius*Math.cos(angle),q.y-radius*Math.sin(angle))<21))radius+=20;
            positions.push({x:radius*Math.cos(angle),y:radius*Math.sin(angle)});
            active.add(id);
            let a=nexusArrows.get(id);
            if(!a){
                a=document.createElement('div');a.className='aio-nexus-peer-arrow';a.setAttribute('aria-hidden','true');
                a.style.cssText='position:fixed;left:50%;top:50%;width:18px;height:18px;pointer-events:none;z-index:9999;filter:drop-shadow(0 1px 2px #17242c)';
                a.innerHTML='<svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg"><path d="M4 3 L13 9 L4 15" fill="none" stroke="#f4cf58" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
                document.body.append(a);nexusArrows.set(id,a);
            }
            a.style.transform='translate(-50%, -50%) rotate('+angle+'rad) translateX('+radius+'px)';
        }
        for(const [id,a] of nexusArrows)if(!active.has(id)){a.remove();nexusArrows.delete(id);}
    }
    function publishPeerPosition(now){
        if(!peerConfig()||peerSocket?.readyState!==1||peerSocket.bufferedAmount>=4096)return;
        // A coordinate-free handshake negotiates privacy before publishing.
        // Old relays ignore hello; never publish hidden positions to them.
        if(!peerRelayArrowVisibility&&now-peerHelloAt>=5000){
            try{originalSend.call(peerSocket,JSON.stringify({t:'hello',arrowVisibility:1}));peerHelloAt=now;}catch{}
        }
        const identity=nxAccountSession?.share===true&&nxAccountToken(nxAccountSession.token)&&nxAccountRelayTrusted();
        if(identity&&peerRelayAccounts&&now-peerAccountAt>=60000){
            try{originalSend.call(peerSocket,JSON.stringify({t:'account',token:nxAccountSession.token}));peerAccountAt=now;}catch{}
        }
        if(cfg.showNexusPeerArrows===false&&!peerRelayArrowVisibility)return;
        if(now-peerLastSent<425)return;
        // Never announce an account-linked cosmetic anonymously while the
        // official relay is verifying the session. Guest skins remain free.
        const suppress=identity&&!peerAccountBound;
        try{originalSend.call(peerSocket,JSON.stringify({t:'position',x:ownPosition.x,y:ownPosition.y,...(validGamePlayerId(myId)?{gameId:myId}:{}),hatSkin:!suppress&&validWinterSkin(selectedWinterSkin().id)?selectedWinterSkin().id:'original',...(peerRelayGear&&!suppress?{gear:nxShopGear(ownPeerGear(),nxShopLook)}: {}),rank:suppress?-1:nxRankId(cfg.visualRank),arrowVisibility:1,showYellow:cfg.showNexusPeerArrows!==false}));peerLastSent=now;peerSent++;}catch{}
    }
    function setPeerYellowArrows(enabled){
        cfg.showNexusPeerArrows=!!enabled;save();
        // Clear legacy receivers' cached positions via leave on old relays.
        if(!enabled&&!peerRelayArrowVisibility&&peerSocket)disconnectPeers();
        peerTick();renderNexusArrows(performance.now());renderPlayerArrow();syncUI();
    }
    function peerTick(){
        const now=performance.now();
        discoverRelay(now);
        const opt=peerConfig();
        if(!opt){
            if(peerSocket||peerConnectPending||peerKey)disconnectPeers();
            peerStatus=!cfg.nexusPeers?'Disabled':!directoryReady?'Finding NEXUS relay…':!selectedRelay()?(directoryFailed?'Relay directory unavailable · retrying':'Awaiting central relay publication'):'Waiting for a match or valid game server';
        }else{
            const key=JSON.stringify(opt);
            if(peerKey!==key){disconnectPeers();peerKey=key;peerRetryAt=0;}
            if(!peerSocket&&!peerConnectPending&&now>=peerRetryAt)connectPeers(opt,key);
            publishPeerPosition(now);
            renderNexusArrows(now);
        }
        setText(get('aio-peer-status'),peerStatus+(peerSocket?.readyState===1?' · '+nexusPeers.size+' peers · '+(peerRelayGear?'Gear skins synced':'Gear skins: relay update needed')+(cfg.showNexusPeerArrows===false&&!peerRelayArrowVisibility?' · Sharing paused: relay update needed':'')+(!publishedRelay?' (saved relay)':''):''));
        nxShopStatus();
        const ackFresh=peerRoomCount!==null&&now-peerLastAck<15000;
        setText(get('aio-peer-detail'),peerSocket?.readyState===1?'Room '+peerRoomTag+' · TX '+peerSent+' · RX '+peerReceived+(ackFresh?' · Relay accepted '+peerAccepted+' · Room users '+peerRoomCount:' · Awaiting relay status'):'');
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPeerArrows();if(!cfg.nexusBackground)disconnectPeers();}else{peerTick();nxRankSchedule();}});

    // Remember legal upgrade choices, scoped to the current game mode.
    // Protocol: server JSON [14, options], client binary [14, item], server clear 34.
    let upgradeOffer=null,upgradePending=null,upgradeMode=null,upgradeHudAnchor=null,upgradeHudButton=null,upgradeRespawn=null,upgradeRespawnObserver=null;
    const UPGRADE_AIM_GRACE=700,UPGRADE_AIM_SEND_MS=50;
    let upgradeAim=null,upgradeLastPickAt=-Infinity,upgradeManualAt=-Infinity;
    // Keep an early offer only on the socket that delivered it. A death,
    // clear-upgrade message or disconnect invalidates the staged offer.
    const upgradeEarlyOffers=new WeakMap(),UPGRADE_EARLY_TTL=5000,UPGRADE_ACK_TIMEOUT=1500;
    function upgradeStage(socket,items,now=performance.now()){
        if(upgradeKey(items)!==null)upgradeEarlyOffers.set(socket,{items:items.slice(),at:now});
    }
    function upgradeTakeStaged(socket,now=performance.now()){
        const pending=upgradeEarlyOffers.get(socket);upgradeEarlyOffers.delete(socket);
        return pending&&now>=pending.at&&now-pending.at<=UPGRADE_EARLY_TTL?pending.items:null;
    }
    function upgradeOfferReady(now){
        // Never send the first saved upgrade before the new life's own
        // movement snapshot exists, even with zero configured delay.
        return !!(alive&&ownPosition&&snapshot>0&&now>=lastPlayerTick&&now-lastPlayerTick<=1000);
    }
    function upgradeReset(){upgradeAimStop(false);upgradeLastPickAt=upgradeManualAt=-Infinity;upgradeOffer=null;upgradePending=null;upgradeMode=null;upgradeHudAnchor=null;upgradeClearRespawn();}
    function upgradeKey(items){
        if(!Array.isArray(items)||!items.length||items.length>64||items.some(x=>!Number.isInteger(x)||x<0||x>254))return null;
        return [...new Set(items)].sort((a,b)=>a-b).join(',');
    }
    function upgradeProfile(){
        if(!['sandbox','classic','event'].includes(upgradeMode))return null;
        if(!cfg.upgradeProfiles||typeof cfg.upgradeProfiles!=='object'||Array.isArray(cfg.upgradeProfiles))cfg.upgradeProfiles={};
        const p=cfg.upgradeProfiles[upgradeMode];
        if(!p||typeof p!=='object'||Array.isArray(p))cfg.upgradeProfiles[upgradeMode]={};
        return cfg.upgradeProfiles[upgradeMode];
    }
    function upgradeConfirm(ids){
        const p=upgradePending;
        if(!p||!Array.isArray(ids)||!ids.includes(p.id))return;
        const profile=upgradeProfile();
        if(profile){profile[p.key]=p.id;save();}
        if(upgradeOffer?.key===p.key)upgradeOffer=null;
        upgradePending=null;
    }
    function upgradeChosen(id,automatic=false,now=performance.now()){
        if(!alive||!upgradeOffer||!upgradeOffer.items.includes(id))return;
        upgradePending={key:upgradeOffer.key,id,automatic,at:now,life:creatorLife};
        upgradeOffer.sent=true;
        if(automatic)upgradeOffer.attempts++;
    }
    function upgradeRetryUnconfirmed(now){
        const offer=upgradeOffer,p=upgradePending;
        // A single bounded retry is permitted only for an unacknowledged
        // automatic selection of the same still-open offer in this life.
        // Never retry a manual choice or an offer cleared by the server.
        if(!offer||!p?.automatic||p.life!==creatorLife||p.key!==offer.key||
            offer.attempts!==1||now-p.at<UPGRADE_ACK_TIMEOUT||!upgradeOfferReady(now))return;
        if(inventory.includes(p.id))return;
        upgradePending=null;offer.sent=false;offer.eligibleAt=null;offer.aimTried=true;
    }
    function upgradeReceive(items){
        if(!alive)return;
        const key=upgradeKey(items);if(key===null)return;
        if(upgradeOffer?.key===key)return;
        // A new server offer replaces the old one; never guess a choice.
        upgradePending=null;
        const now=performance.now();
        upgradeOffer={key,items:[...new Set(items)],sent:false,receivedAt:now,readyAt:now+60,eligibleAt:null,icons:[],aimTried:false,attempts:0};
        if(upgradeAim){
            // A new offer continues the same visual session, even during the delay.
            if(upgradeAim.timer!=null)clearTimeout(upgradeAim.timer);
            upgradeAim.timer=null;upgradeAim.phase='hold';
            upgradeAim.until=Math.max(upgradeAim.until,upgradeReadyAt(upgradeOffer)+UPGRADE_AIM_GRACE);
        }
        setTimeout(upgradeReplay,60);
    }
    // Observe the actual canvas item positions; never move the physical cursor.
    function upgradeCaptureIcon(canvas,b,now){
        const offer=upgradeOffer;if(!offer||offer.sent||!b||!canvas.width||!canvas.height||!cfg.rememberUpgrades)return;
        const x=b.x+b.w/2,y=b.y+b.h/2;
        offer.icons=offer.icons.filter(v=>v.canvas===canvas&&now-v.at<=120);
        const duplicate=offer.icons.find(v=>Math.abs(v.x-x)<Math.max(3,Math.min(v.w,b.w)*.25)&&Math.abs(v.y-y)<Math.max(3,Math.min(v.h,b.h)*.25));
        const icon={canvas,x,y,w:b.w,h:b.h,at:now,width:canvas.width,height:canvas.height};
        if(duplicate)Object.assign(duplicate,icon);else if(offer.icons.length<64)offer.icons.push(icon);
    }
    function upgradeAimTarget(offer,id,now){
        const canvas=get('game-canvas');if(!canvas||!canvas.isConnected)return null;
        const icons=offer.icons.filter(v=>v.canvas===canvas&&v.width===canvas.width&&v.height===canvas.height&&now-v.at<=120);
        // Only map a complete, single row in server-offer order.
        if(icons.length!==offer.items.length||!icons.length)return null;
        icons.sort((a,b)=>a.x-b.x);
        if(icons.some((v,i)=>Math.abs(v.y-icons[0].y)>Math.min(v.h,icons[0].h)*.55||
            i>0&&v.x-icons[i-1].x<Math.min(v.w,icons[i-1].w)*.4))return null;
        const icon=icons[offer.items.indexOf(id)];if(!icon)return null;
        const rect=canvas.getBoundingClientRect();if(!(rect.width>0&&rect.height>0))return null;
        return Math.atan2((icon.y/canvas.height-.5)*rect.height,(icon.x/canvas.width-.5)*rect.width);
    }
    // Independent local preferences for automatic upgrade selection.
    function upgradeDelayMs(value=cfg.upgradeDelayMs){
        return Number.isFinite(value)?Math.max(0,Math.min(5000,Math.round(value))):500;
    }
    function upgradePlayersBlocked(now=performance.now()){
        return cfg.upgradeOnlyClear===true&&(nearby!==0||now<lastPlayerTick||now-lastPlayerTick>1000||waitingAfterPlayers(now));
    }
    function upgradeReadyAt(offer){
        const delay=upgradeDelayMs();
        return Math.max(offer.readyAt,offer.receivedAt+delay,upgradeLastPickAt+delay);
    }
    function upgradeAimAllowed(){
        return !!(cfg.rememberUpgrades&&!upgradePlayersBlocked()&&alive&&!document.hidden&&!blocked()&&!automationBlocked()&&
            ownPosition&&ws?.readyState===1&&ws.bufferedAmount<2048&&performance.now()-lastPlayerTick<=1000&&!creatorPending&&!millJob&&!holdOneDown&&!holdSpinActive&&
            !attacking&&!autoAttacking&&!qOneDown&&!foodKeyDown&&!manualSelection&&!capture&&
            !nxPadState?.visualAim?.active&&!nxPadState?.attackOwned&&!nxPadState?.buildType&&!creatorDirectionActive(performance.now()));
    }
    function upgradeAimStop(restore=true){
        const v=upgradeAim;if(!v)return;upgradeAim=null;
        if(v.timer!=null)clearTimeout(v.timer);
        if(v.frame!=null)cancelAnimationFrame(v.frame);
        if(restore&&alive&&ws===v.socket&&creatorLife===v.life&&ws.readyState===1&&!creatorPending&&!millJob&&!holdSpinActive&&!creatorDirectionActive(performance.now())){
            const direction=v.restore||aim;
            if(direction?.length===2)try{aim=direction.slice();send(13,...direction);}catch{}
        }
    }
    function upgradeAimManual(){
        upgradeManualAt=performance.now();upgradeAimStop(true);
    }
    // Physical pointer input updates the return direction, not the active
    // upgrade target. This also handles a move with no native aim packet.
    function upgradeRememberPointer(point){
        const v=upgradeAim;if(!v)return;
        const rect=get('game-canvas')?.getBoundingClientRect();
        if(!(rect?.width>0&&rect?.height>0))return;
        const x=point.x-rect.left-rect.width/2,y=point.y-rect.top-rect.height/2;
        if(Math.hypot(x,y)>3)v.restore=spinAngleBytes(Math.atan2(y,x));
    }
    function upgradeVisualAim(){
        const v=upgradeAim,now=performance.now();
        return v&&v.socket===ws&&v.life===creatorLife&&now<=v.until&&upgradeAimAllowed()?v:null;
    }
    function upgradeAimPacket(p,data){
        const v=upgradeAim;if(!v||!p)return data;
        const attack=p[0]===9||p[0]===19||p[0]===23&&(p.length>1?!!p[1]:!autoAttacking);
        if(attack){
            // Preserve the actual attack heading, not the cosmetic direction.
            if((p[0]===9||p[0]===19)&&p.length===3)v.restore=[p[1],p[2]];
            upgradeAimManual();return data;
        }
        if(p[0]===13&&p.length===3&&upgradeVisualAim()){
            if(!creatorDirectionNativeSync)v.restore=[p[1],p[2]];
            return new Uint8Array([13,...v.direction]);
        }
        return data;
    }
    function upgradeAimStep(v,now,force=false){
        if(upgradeAim!==v)return false;
        if(v.phase==='turn'){
            const t=Math.max(0,Math.min(1,(now-v.turnAt)/v.turnMs)),ease=t*t*(3-2*t);
            v.angle=spinAngleDiff(v.from+v.delta*ease,0);
        }
        const direction=spinAngleBytes(v.angle);
        v.direction=direction;
        const changed=!v.sentDirection||v.sentDirection[0]!==direction[0]||v.sentDirection[1]!==direction[1];
        if((changed&&(force||now-v.sentAt>=UPGRADE_AIM_SEND_MS))||now-v.sentAt>=200){
            try{send(13,...direction);v.sentDirection=direction.slice();v.sentAt=now;}catch{upgradeAimStop(false);return false;}
        }
        return true;
    }
    function upgradeAimFrame(v,now){
        v.frame=null;if(upgradeAim!==v)return;
        if(!upgradeVisualAim()){
            if(upgradeOffer&&!upgradeOffer.sent&&upgradePlayersBlocked(now))upgradeOffer.aimTried=false;
            upgradeAimStop(true);return;
        }
        if(upgradeAimStep(v,now)&&upgradeAim===v)v.frame=requestAnimationFrame(t=>upgradeAimFrame(v,t));
    }
    function upgradeAimStart(offer,id,angle,now){
        if(!Number.isFinite(angle))return false;
        let v=upgradeAim;
        if(!v){
            const restore=(aim||serverAim)?.slice();if(!restore)return false;
            const base=(restore[0]|restore[1]<<8)*spinTau/65535-Math.PI;
            v={angle:base,base,offset:0,started:now,socket:ws,life:creatorLife,restore,direction:restore.slice(),
                sentDirection:null,sentAt:-Infinity,timer:null,frame:null,upgrade:true,phase:'hold'};
            upgradeAim=v;
        }
        if(v.timer!=null)clearTimeout(v.timer);
        const delta=spinAngleDiff(angle,v.angle),turnMs=Math.round(150+Math.abs(delta)/Math.PI*150);
        Object.assign(v,{offer,id,phase:'turn',from:v.angle,delta,turnAt:now,turnMs,selectAt:now+turnMs+60,until:now+turnMs+UPGRADE_AIM_GRACE});
        offer.aimTried=true;
        if(!upgradeAimStep(v,now,true))return false;
        if(v.frame==null)v.frame=requestAnimationFrame(t=>upgradeAimFrame(v,t));
        v.timer=setTimeout(()=>{if(upgradeAim===v){v.timer=null;upgradeReplay();}},turnMs+60);
        return true;
    }
    function upgradeReplay(){
        const now=performance.now();
        if(cfg.rememberUpgrades&&!automationBlocked())upgradeRetryUnconfirmed(now);
        const offer=upgradeOffer,profile=upgradeProfile();
        const paused=upgradePlayersBlocked(now),waiting=!!offer&&!offer.sent&&now<upgradeReadyAt(offer);
        const id=offer&&profile?profile[offer.key]:null,valid=!!offer&&Number.isInteger(id)&&offer.items.includes(id);
        if(offer&&!offer.sent&&(paused||waiting))offer.eligibleAt=null;
        if(upgradeAim){
            const v=upgradeAim;
            if(paused||!upgradeAimAllowed()||v.socket!==ws||v.life!==creatorLife){
                if(offer&&!offer.sent&&v.offer===offer)offer.aimTried=false;
                upgradeAimStop(true);
            }else if(offer&&!offer.sent&&!valid){
                upgradeAimStop(true);
            }else{
                // Waiting for the next saved choice is not the end of the sequence.
                if(valid&&!offer.sent){
                    v.until=Math.max(v.until,upgradeReadyAt(offer)+UPGRADE_AIM_GRACE);
                    if(waiting&&v.phase==='turn'){
                        if(v.timer!=null)clearTimeout(v.timer);
                        v.timer=null;v.phase='hold';offer.aimTried=false;
                    }
                }
                if(now>v.until)upgradeAimStop(true);
            }
        }
        if(!cfg.rememberUpgrades||automationBlocked()||!offer||offer.sent||upgradePending||!profile||
            !upgradeOfferReady(now)||creatorPending||millJob||ws.bufferedAmount>=2048||paused||waiting||!valid)return;
        if(offer.eligibleAt===null)offer.eligibleAt=now;
        if(upgradeAim?.phase==='turn'&&(upgradeAim.offer!==offer||upgradeAim.id!==id)){
            const v=upgradeAim;if(v.timer!=null)clearTimeout(v.timer);v.timer=null;v.phase='hold';offer.aimTried=false;
        }
        if(upgradeAim?.phase==='turn'&&upgradeAim.offer===offer&&now<upgradeAim.selectAt)return;
        if(!offer.aimTried&&upgradeAimAllowed()&&now-upgradeManualAt>=350){
            const angle=upgradeAimTarget(offer,id,now);
            if(angle!==null&&upgradeAimStart(offer,id,angle,now))return;
            if(angle===null&&now<offer.eligibleAt+250){offer.retryTimer??=setTimeout(()=>{offer.retryTimer=null;if(upgradeOffer===offer)upgradeReplay();},50);return;}
        }
        if(upgradeAim?.phase==='turn'&&upgradeAim.offer===offer&&!upgradeAimStep(upgradeAim,now,true))return;
        upgradeChosen(id,true,now);
        try{
            send(14,id);upgradeLastPickAt=now;
            if(upgradeAim){
                const v=upgradeAim;v.phase='hold';v.until=now+UPGRADE_AIM_GRACE;
                if(v.timer!=null)clearTimeout(v.timer);v.timer=null;
            }
        }catch{upgradePending=null;offer.sent=false;offer.attempts=Math.max(0,offer.attempts-1);upgradeAimStop(true);}
    }
    function upgradeSettingsSync(root){
        const enable=root.querySelector('#nx-upgrade-enable'),delay=root.querySelector('#nx-upgrade-delay'),clear=root.querySelector('#nx-upgrade-only-clear');
        if(enable)enable.checked=!!cfg.rememberUpgrades;
        const hud=root.querySelector('#nx-upgrade-show-hud');if(hud)hud.checked=cfg.showUpgradeHudButton!==false;
        const ms=upgradeDelayMs();
        if(delay&&Number(delay.value)!==ms)delay.value=String(ms);
        if(clear)clear.checked=cfg.upgradeOnlyClear===true;
        setText(root.querySelector('#nx-upgrade-delay-value'),ms+' ms');
        const status=!cfg.rememberUpgrades?'Disabled':!alive?'Waiting for match':upgradePlayersBlocked()?'Paused · nearby players or awaiting clear area':'Ready';
        setText(root.querySelector('#nx-upgrade-status'),status);
    }
    function upgradeClearRespawn(){
        upgradeRespawn=null;upgradeRespawnObserver?.disconnect();upgradeRespawnObserver=null;
    }
    // Observe the native respawn controls instead of relying exclusively
    // on timers that may be delayed when the tab is hidden.
    function upgradeQueueRespawn(socket,mode,server){
        if(!cfg.rememberUpgrades||!['sandbox','classic','event'].includes(mode))return;
        upgradeClearRespawn();
        upgradeRespawn={socket,mode,server,at:performance.now()};
        try{
            upgradeRespawnObserver=new MutationObserver(upgradeRespawnTick);
            for(const id of ['homepage','play','pop-ui','pop-settings','pop-death']){
                const el=get(id);
                if(el)upgradeRespawnObserver.observe(el,{attributes:true,attributeFilter:['style','class','disabled','aria-disabled','hidden'],childList:true});
            }
        }catch{}
        queueMicrotask(upgradeRespawnTick);
    }
    function upgradeRespawnTick(){
        const r=upgradeRespawn;if(!r)return;
        if(!cfg.rememberUpgrades||alive||ws!==r.socket||performance.now()-r.at>15000||
            currentMode()!==r.mode||get('server-select')?.value!==r.server||
            r.socket.readyState!==1){upgradeClearRespawn();return;}
        const play=get('play');
        if(!visible(get('homepage'))||!visible(play)||play.disabled||play.getAttribute('aria-disabled')==='true'||
            ['pop-progress-loss','pop-confirmation','pop-disconnected','pop-kick','pop-error','pop-settings'].some(id=>visible(get(id))))return;
        upgradeClearRespawn();
        play.click();
    }
    function upgradeHudTick(){
        if(!document.body)return;
        if(!upgradeHudButton){
            const b=document.createElement('button');b.type='button';b.id='nx-remember-upgrades';
            b.style.cssText='position:fixed;z-index:10000;width:30px;height:30px;padding:0;border-radius:4px;border:2px solid #687981;color:#fff;font:700 18px system-ui;cursor:pointer;pointer-events:auto;display:none;box-sizing:border-box;';
            b.title='Remember upgrades + auto respawn';
            b.setAttribute('aria-label','Remember upgrades + auto respawn');
            for(const type of ['pointerdown','mousedown','mouseup','pointerup'])b.addEventListener(type,e=>e.stopPropagation());
            b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();cfg.rememberUpgrades=!cfg.rememberUpgrades;save();upgradeHudTick();upgradeReplay();syncUI();});
            document.body.append(b);upgradeHudButton=b;
        }
        const b=upgradeHudButton;
        if(cfg.showUpgradeHudButton===false||!alive||!hudPlaying||opened){b.style.display='none';return;}
        b.style.display='block';b.style.background=cfg.rememberUpgrades?'#547c51':'#35424a';
        b.textContent=cfg.rememberUpgrades?'✓':'↻';
        b.setAttribute('aria-pressed',String(!!cfg.rememberUpgrades));
        const anchor=upgradeHudAnchor;
        const nativeWood=document.querySelector('#wood-count,#wood-resource,#resource-wood,#wood-counter');
        let x=innerWidth-46,y=innerHeight-52;
        if(nativeWood&&visible(nativeWood)){
            const r=nativeWood.getBoundingClientRect();x=r.right-30;y=r.bottom+5;
        }else if(anchor&&performance.now()-anchor.at<1500){
            const r=anchor.canvas.getBoundingClientRect();
            const sx=r.width/anchor.canvas.width,sy=r.height/anchor.canvas.height;
            x=r.left+(anchor.x+anchor.w)*sx-30;y=r.top+(anchor.y+anchor.h)*sy+5;
        }
        b.style.left=Math.max(0,Math.min(innerWidth-30,x))+'px';
        b.style.top=Math.max(0,Math.min(innerHeight-30,y))+'px';
    }
    function resetLife() {
        creatorDirectionClear(false);
        nxAiBodyPending.clear();nxShopClear();
        nxRankClear();
        secretLastScan=null;
        nxSkidReset();
        secretModuleQuietSince=null;
        upgradeReset();
        creatorCancelFood(false);creatorLife++;creatorFood=null;creatorUsedSnapshot=-1;creatorMode=null;creatorFoodResult='idle';creatorFoodSerial=0;creatorFoodResultAt=0;creatorFoodServer=null;creatorFoodServerAt=0;creatorClown=false;creatorLastEatAt=-Infinity;creatorTimingLast=null;
        ownPosition=null;ownSpawnNickname='';ownNameplateState=null;disconnectPeers();resetWinterTracking();
        for (const arrow of playerArrows.values()) arrow.remove();
        playerArrows.clear(); playerDirections = []; clearSince = null; hadPlayers = false;
        myId = null; nearby = null; lastPlayerTick = 0; alive = false; power = false;
        wood = stone = null; heldItem = null; manualSelection = null; snapshot = 0; lastPlacedSnapshot = -1;
        aim = serverAim = null; millJob = null; inventory = []; restorePending = null; attacking = autoAttacking = false;
        manualUntil=0;batchPending=null;millFailures=0;retryAt=0;millCount=null;counterSignature=null;lastAttemptMove=0;restoreFault=false;
        millLastPosition=millLastTry=millTravel=null;millEstimate=0;millResourceAt=0;stop();
        secretModuleScope?.emit('reset',secretGameState());
    }
    function bind(socket) {
        if (bound.has(socket)) return;
        bound.add(socket);
        trackSwitchSocket(socket);
        const info=nxGameLinkInfo.get(socket);
        let pending=Promise.resolve(),queued=0;
        function receive(data){
            if(!nxCanReceive(socket,info?.serial,nxActiveSerial)){switchStats.stalePackets++;return;}
            if (typeof data === 'string') {
                let m; try { m = JSON.parse(data); } catch { return; }
                if (!Array.isArray(m)) return;
                rememberPeerPlayerNames(socket,m);nxRankObserveClan(socket,m);
                if (m[0] === 35 && Array.isArray(m[4])) {
                    const spawn=Number(m[1]);
                    if(socket===ws&&alive&&myId===spawn){switchStats.duplicateSpawn++;return;}
                    if(info)nxActiveSerial=Math.max(nxActiveSerial,info.serial);
                    const earlyUpgrade=upgradeTakeStaged(socket);
                    ws = socket; resetLife(); alive = true; preferredDone=true; myId = Number(m[1]);ownSpawnNickname=String(get('nickname')?.value||'').trim();creatorMode=currentMode();
                    serverPlayPendingUntil=0;if(serverListPanel)serverListPanel.hidden=true;
                    upgradeMode=currentMode();startHatSession(socket,upgradeMode);
                    if(cfg.autoBuyHats)queueMicrotask(autoBuyHatTick);
                    inventory = m[4].slice(); power = inventory.includes(POWERMILL); opened = false; syncUI();
                    nxNoticeLifeChanged(false);
                    if(earlyUpgrade)upgradeReceive(earlyUpgrade);
                } else if (socket === ws && m[0] === 15) {
                    nxSkidPingPacket(m);
                } else if (m[0] === 14 && isGameSocket(socket)) {
                    if(socket===ws&&alive)upgradeReceive(m[1]);else upgradeStage(socket,m[1]);
                } else if (socket === ws && m[0] === 19) {
                    upgradeEarlyOffers.delete(socket);
                    const mode=upgradeMode,server=get('server-select')?.value,wasAlive=alive;
                    endHatLife(socket);resetLife(); opened = false; serverPlayPendingUntil=0;syncUI();
                    if(wasAlive){nxNoticeLifeChanged(true);upgradeQueueRespawn(socket,mode,server);}
                }
                return;
            }
            const p=bytes(data);if(!p)return;
            nxRankObserveClan(socket,p,true);
            if(p[0]===34)upgradeEarlyOffers.delete(socket);
            if(p[0]===5)observeHatStore(socket,p);if(socket===ws)handleBinary(p);
        }
        // Blob conversion is asynchronous; preserve per-socket message order
        // without delaying ordinary ArrayBuffer packets. Old sockets cannot
        // resurrect a previous life after a newer game socket has spawned.
        socket.addEventListener('message',e=>{
            const data=e.data;
            if(!(data instanceof Blob)&&!queued){receive(data);return;}
            queued++;
            pending=pending.then(async()=>{
                if(!nxCanReceive(socket,info?.serial,nxActiveSerial)){switchStats.stalePackets++;return;}
                receive(data instanceof Blob?await data.arrayBuffer():data);
            }).catch(()=>nxConnectionEvent('packet-read-error')).finally(()=>{queued--;});
        });
        socket.addEventListener('close', () => { upgradeEarlyOffers.delete(socket);hatSessions.delete(socket); if (socket === ws) { resetLife(); ws = null; opened = false;serverPlayPendingUntil=0;syncUI(); } });
    }
    // Movement snapshots: packet 20, 19-byte records, player type 0.
    // Protocol reference: Murka, Sploop.io Socket API (MIT), GreasyFork 550560.
    function scanPlayers(p, self) {
        if (p[0] !== 20 || (p.length - 1) % 19 !== 0 || !Number.isInteger(self)) return null;
        const others = new Map();
        let own = null;
        for (let i = 1; i + 18 < p.length; i += 19) {
            if (p[i] !== 0) continue;
            const id = p[i+2] | (p[i+3] << 8);
            const pos = { globalId:p[i+1], x: p[i+4] | (p[i+5] << 8), y: p[i+6] | (p[i+7] << 8), item: p[i+10], hat: p[i+11], clanId:p[i+12], angle: p[i+9], health: p[i+13]*100/255, clown:!!(p[i+8]&128) };
            if (p[i+8] & 2 || p[i+13] === 0) {
                if (id === self) own = null;
                else others.delete(id);
                continue;
            }
            if (id === self) own = pos;
            else others.set(id, pos);
        }
        if (!own) return null;
        const directions = [];
        for (const [id,pos] of others) {
            const dx = pos.x - own.x, dy = pos.y - own.y;
            directions.push({ id, globalId:pos.globalId, x:pos.x, y:pos.y, angle: Math.atan2(dy,dx), distance: Math.hypot(dx,dy), item:pos.item,hat:pos.hat,clanId:pos.clanId });
        }
        directions.sort((a,b)=>a.distance-b.distance || a.id-b.id);
        return { count: others.size, directions, globalId:own.globalId, item: own.item, hat:own.hat, clanId:own.clanId, angle: own.angle, x:own.x, y:own.y, health:own.health,clown:own.clown };
    }

    // Official YouTube playlist embed, independent of combat and visible
    // during the match. Playback starts only following an explicit click.
    const nxDefaultPlaylist='PLBVbqGm8XQIg';
    let nxMusicPlayer=null;
    function nxMusicPlaylistId(raw){
        const value=String(raw||'').trim(),valid=/^[A-Za-z0-9_-]{10,100}$/;
        if(valid.test(value))return value;
        const match=value.match(/^https:\/\/(?:youtube\.com|www\.youtube\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be)\/[^?#]*\?([^#]*)(?:#.*)?$/i);
        if(!match)return null;
        const list=match[1].split('&').filter(pair=>pair.startsWith('list='));
        if(list.length!==1)return null;
        try{const id=decodeURIComponent(list[0].slice(5));return valid.test(id)?id:null;}catch{return null;}
    }
    function nxMusicUrl(id,embed=false){
        if(!/^[A-Za-z0-9_-]{10,100}$/.test(String(id)))return null;
        return (embed?'https://www.youtube.com/embed/videoseries?list=':'https://www.youtube.com/playlist?list=')+id+(embed?'&autoplay=1&controls=1&loop=1&playsinline=1':'');
    }
    function nxMusicStop(){
        nxMusicPlayer?.remove();nxMusicPlayer=null;
        const status=get('nx-music-status');if(status)status.textContent='Player closed.';
    }
    function nxMusicStart(id){
        const url=nxMusicUrl(id,true);if(!url||!document.body)return false;
        if(nxMusicPlayer?.isConnected&&nxMusicPlayer.dataset.playlist===id)return true;
        nxMusicStop();
        const panel=document.createElement('aside');panel.id='nx-music-player';panel.dataset.playlist=id;
        panel.setAttribute('aria-label','YouTube playlist player');
        panel.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483000;box-sizing:border-box;width:min(356px,calc(100vw - 24px));min-width:218px;padding:8px;background:#1f303d;color:#eef4f7;border:1px solid #536e80;border-radius:10px;box-shadow:0 6px 24px #0005;font:12px/1.4 system-ui;pointer-events:auto;';
        const header=document.createElement('div');header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;flex-wrap:wrap';
        const title=document.createElement('strong');title.textContent='YouTube playlist';
        const move=document.createElement('button');move.type='button';move.textContent='Move';move.style.cssText='cursor:pointer;padding:5px 8px';
        let left=false;move.addEventListener('click',()=>{left=!left;panel.style.left=left?'12px':'auto';panel.style.right=left?'auto':'12px';});
        const close=document.createElement('button');close.type='button';close.textContent='Stop';close.style.cssText='cursor:pointer;padding:5px 8px';close.addEventListener('click',nxMusicStop);
        header.append(title,move,close);
        const frame=document.createElement('iframe');frame.title='YouTube playlist';frame.src=url;frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;
        frame.style.cssText='display:block;width:100%;height:200px;min-width:200px;border:0;background:#111;border-radius:4px';
        const link=document.createElement('a');link.href=nxMusicUrl(id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open on YouTube';link.style.cssText='display:inline-block;color:#b4d7e5;margin-top:6px';
        panel.append(header,frame,link);
        for(const type of ['pointerdown','pointerup','click','keydown','keyup','wheel'])panel.addEventListener(type,e=>e.stopPropagation());
        document.body.append(panel);nxMusicPlayer=panel;return true;
    }
    function nxSoundsPanel(){
        const section=document.createElement('section');
        section.innerHTML='<div class="aio-appearance-card"><div class="aio-appearance-title">YouTube playlist</div><label class="aio-row" style="flex-wrap:wrap">Playlist URL or ID <input id="nx-music-url" class="aio-community-input" type="text" style="width:100%" autocomplete="off"></label><div class="aio-row" style="flex-wrap:wrap"><button type="button" class="aio-bind" id="nx-music-play">Play playlist</button><button type="button" class="aio-bind" id="nx-music-stop">Stop</button><button type="button" class="aio-bind" id="nx-music-open">Open on YouTube</button></div><p style="font:11px/1.45 system-ui;color:#aab8bf;margin:5px 3px 8px">Music plays in the visible YouTube player independently of hits and damage. Use its controls for pause, volume and skipping tracks. Some playlists cannot be embedded.</p><div id="nx-music-status" style="font:11px system-ui;color:#92b5c7;margin:4px 3px"></div></div>';
        const input=section.querySelector('#nx-music-url'),status=section.querySelector('#nx-music-status');
        input.value=nxMusicUrl(nxMusicPlaylistId(cfg.musicPlaylist)||nxDefaultPlaylist);
        const selected=()=>{const id=nxMusicPlaylistId(input.value);if(!id){status.textContent='Enter a valid YouTube playlist link.';return null;}cfg.musicPlaylist=id;save();return id;};
        section.querySelector('#nx-music-play').addEventListener('click',()=>{const id=selected();if(id)status.textContent=nxMusicStart(id)?'Player opened. Press Play in the player if autoplay is blocked.':'Could not open player.';});
        section.querySelector('#nx-music-stop').addEventListener('click',nxMusicStop);
        section.querySelector('#nx-music-open').addEventListener('click',()=>{const id=selected();if(id)window.open(nxMusicUrl(id),'_blank','noopener,noreferrer');});
        input.addEventListener('change',()=>{if(selected())status.textContent='Playlist saved.';});
        collapseGroup(section,'Sounds');return section;
    }

    // Match relay peers to visible native players one-to-one. The game ID is
    // ephemeral and only meaningful within this game server. Legacy peers use
    // a conservative position match; ambiguous matches leave blue arrows intact.
    function matchNexusPlayers(targets,peers,now,self){
        const matched=new Map(),used=new Set();
        const active=[...peers].filter(([,p])=>now-p.at<=1500&&now>=p.at);
        const byId=new Map(targets.map(t=>[t.id,t]));
        for(const [id,p] of active){
            if(!validGamePlayerId(p.gameId)||p.gameId===self)continue;
            const target=byId.get(p.gameId);
            if(!target||used.has(target.id)||Math.hypot(target.x-p.x,target.y-p.y)>350)continue;
            matched.set(id,target);used.add(target.id);
        }
        const candidates=[];
        for(const [id,p] of active){
            if(validGamePlayerId(p.gameId)||matched.has(id))continue;
            const radius=Math.min(180,45+(now-p.at)*0.20);
            const near=targets.filter(t=>!used.has(t.id)).map(t=>({t,d:Math.hypot(t.x-p.x,t.y-p.y)})).filter(c=>c.d<=radius).sort((a,b)=>a.d-b.d);
            if(near.length&&(!near[1]||near[1].d-near[0].d>40))candidates.push({id,t:near[0].t,d:near[0].d});
        }
        candidates.sort((a,b)=>a.d-b.d);
        for(const c of candidates)if(!used.has(c.t.id)&&candidates.filter(q=>q.t.id===c.t.id).length===1){matched.set(c.id,c.t);used.add(c.t.id);}
        return matched;
    }
    function renderPlayerArrow() {
        const show = cfg.showPlayerArrow && !nxSkidLmao.arrows && alive && playerDirections.length &&
            !blocked() && performance.now() - lastPlayerTick <= 1000 && !automationBlocked();
        if (!show) { for (const arrow of playerArrows.values()) arrow.hidden = true; return; }
        if (!document.body) return;
        const active = new Set(), positioned = [];
        const matches=cfg.showNexusPeerArrows&&peerConfig()?matchNexusPlayers(playerDirections,nexusPeers,performance.now(),myId):new Map();
        const yellowIds=new Set([...matches].filter(([id])=>nexusPeers.get(id)?.showYellow!==false).map(([,t])=>t.id));
        for (const target of playerDirections) {
            if(yellowIds.has(target.id))continue;
            active.add(target.id);
            let arrow = playerArrows.get(target.id);
            if (!arrow) {
                arrow = document.createElement('div');
                arrow.className = 'aio-player-arrow';
                arrow.setAttribute('aria-hidden', 'true');
                arrow.style.cssText = 'position:fixed;left:50%;top:50%;width:18px;height:18px;pointer-events:none;z-index:9999;filter:drop-shadow(0 1px 2px #17242c);';
                arrow.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg"><path d="M4 3 L13 9 L4 15" fill="none" stroke="#92b5c7" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
                document.body.append(arrow); playerArrows.set(target.id,arrow);
            }
            let radius = 72;
            while (positioned.some(p=>Math.hypot(p.x-radius*Math.cos(target.angle),p.y-radius*Math.sin(target.angle))<19)) radius += 20;
            positioned.push({x:radius*Math.cos(target.angle),y:radius*Math.sin(target.angle)});
            arrow.hidden = false;
            arrow.style.transform = 'translate(-50%, -50%) rotate(' + target.angle + 'rad) translateX('+radius+'px)';
        }
        for (const [id,arrow] of playerArrows) if (!active.has(id)) { arrow.remove(); playerArrows.delete(id); }
    }
    function clearState(count, now, prior) {
        if (count === null) return {hadPlayers:prior.hadPlayers,clearSince:null};
        if (count > 0) return {hadPlayers:true,clearSince:null};
        return {hadPlayers:prior.hadPlayers,clearSince:prior.clearSince ?? now};
    }
    function waitingAfterPlayers(now=performance.now()) {
        return hadPlayers && (clearSince === null || now-clearSince < 2000);
    }
    function playersBlocked() {
        return cfg.pauseForPlayers && (nearby === null || performance.now() - lastPlayerTick > 1000 || nearby > 0 || waitingAfterPlayers());
    }
    // Manual input always wins. The quiet window applies to automation only.
    function manualPriority(now=performance.now()){
        manualUntil=Math.max(manualUntil,now+MANUAL_QUIET);
        if(batchPending)batchPending.manual=true;
        restorePending=null;restoreFault=false;
    }
    function noteSelection(op,id,now=performance.now()){
        manualPriority(now);
        // Only a SELECT_BY_ID packet establishes an exact expected item ID.
        manualSelection={snapshot,expected:op===2?id:null,at:now,observed:null,stable:0};
    }
    function observeManual(now){
        if(!manualSelection||snapshot<=manualSelection.snapshot||heldItem===null)return;
        const m=manualSelection;
        if(m.observed===heldItem)m.stable++;else{m.observed=heldItem;m.stable=1;}
        if(now>=manualUntil&&((m.expected!==null&&heldItem===m.expected)||(m.expected===null&&m.stable>=2)))manualSelection=null;
        // Never restore a guessed old item if a manual selection is rejected.
        // Leave automation paused until a new explicit selection.
    }
    function decodeMillCount(p){
        // Public Windmill Warning uses packet 36, byte 6, with a limit of 8.
        // Other construction slots are independent and may change.
        if(p[0]!==36||p.length<7||p.length>65)return null;
        const n=p[6];
        return Number.isInteger(n)&&n>=0&&n<=MILL_LIMIT?n:null;
    }
    function finishMillBatch(success,now){
        batchPending=null;
        // Retry on the next distinct movement snapshot, not a time backoff.
        millFailures=success?0:Math.min(5,millFailures+1);retryAt=now;
    }
    function noteMillAck(job,n,now,field){
        if(n<=job[field])return;
        job[field]=n;
        job.lastAck=now;
    }
    function advanceMillBatch(now){
        const job=batchPending;if(!job)return;
        const resource=job.manual?0:job.resourceConfirmed;
        const confirmed=Math.min(job.attempts,Math.max(job.countConfirmed,resource));
        // Release immediately when all placements are acknowledged. A short
        // quiet window coalesces partial confirmations from the same batch.
        if(confirmed&&(confirmed>=job.attempts||now-job.lastAck>=MILL_ACK_QUIET||now-job.at>=MILL_ACK_TIMEOUT)){
            millEstimate=Math.min(MILL_LIMIT,Math.max(effectiveMillCount(),job.baseEstimate+confirmed));
            finishMillBatch(true,now);
        }else if(now-job.at>=MILL_ACK_TIMEOUT)finishMillBatch(false,now);
    }
    function observeCounter(p){
        if(!alive)return;
        const n=decodeMillCount(p);
        if(n===null)return;
        const now=performance.now(),old=millCount;
        millCount=n;millEstimate=n;
        if(batchPending){
            const baseline=batchPending.count===null?batchPending.baseEstimate:batchPending.count;
            noteMillAck(batchPending,Math.max(0,n-baseline),now,'countConfirmed');
            if(n===MILL_LIMIT){finishMillBatch(true,now);return;}
            advanceMillBatch(now);
        }
        if(old!==null&&n<old){millFailures=0;retryAt=0;millLastTry=null;}
    }
    function observeMillResources(now){
        millResourceAt=now;
        const job=batchPending;
        if(!job||job.manual||attacking||autoAttacking)return;
        const dw=job.wood-wood,ds=job.stone-stone,n=dw/100;
        // Exact paired costs also unblock a batch when the count packet is
        // delayed. Never use unrelated/manual spending as confirmation.
        if(Number.isInteger(n)&&n>=1&&n<=job.attempts&&ds===50*n){
            noteMillAck(job,n,now,'resourceConfirmed');
            advanceMillBatch(now);
        }
    }
    function updateMillTravel(now){
        if(!ownPosition){millLastPosition=null;millTravel=null;return;}
        const current={x:ownPosition.x,y:ownPosition.y,at:now};
        const previous=millLastPosition;
        millLastPosition=current;
        if(!previous||now-previous.at>1000){millTravel=null;return;}
        const dx=current.x-previous.x,dy=current.y-previous.y,d=Math.hypot(dx,dy);
        if(d>600){millTravel=null;millLastTry=null;return;}
        if(d>0)millTravel={dx,dy,at:now};
        else if(millTravel&&now-millTravel.at>250)millTravel=null;
    }
    function settleMill(now){
        advanceMillBatch(now);
        if(restorePending&&heldItem!==null){
            const pending=restorePending;
            if(snapshot<=pending.snapshot)return;
            if(heldItem===pending.item){
                pending.stable++;
                // A fresh snapshot confirms the restored item. No extra delay.
                restorePending=null;
                return;
            }
            pending.stable=0;
            if(heldItem!==POWERMILL){
                // Native selection changed. Never force a different weapon.
                if(now-pending.at>=1500){restorePending=null;restoreFault=false;}
                return;
            }
            if(automationBlocked()||attacking||autoAttacking||manualSelection||now<manualUntil)return;
            if(now-pending.lastRetry>=400&&pending.retries<2){
                pending.retries++;pending.lastRetry=now;
                send(18);send(2,pending.item);
                if(aim||pending.aim)send(13,...(aim||pending.aim));
            }else if(pending.retries>=2&&now-pending.lastRetry>=1000){
                restorePending=null;restoreFault=true;
            }
        }
    }
    window.addEventListener('keydown',e=>{
        if(e.isTrusted&&alive&&!editing()&&/^(?:Digit[0-9]|Numpad[0-9])$/.test(e.code))manualPriority();
    },true);
    function millAvailable(wood,stone,count){
        if(wood===null||stone===null)return 0;
        return Math.max(0,Math.min(3,Math.floor(wood/100),Math.floor(stone/50),count===null?3:MILL_LIMIT-count));
    }
    let backgroundServiceAt=-Infinity;
    function handleBinary(p) {
        if(secretModuleScope?.has('packet')&&[2,5,8,15,20,34,36].includes(p[0]))secretModuleScope.emit('packet',Object.freeze(Array.from(p)));
        if(p[0]===15)nxSkidPingPacket(p);
        if(p[0]===20)nxSkidTrack(p);
        if(p[0]===34){upgradeOffer=null;return;}
        if(p[0]===36){observeCounter(p);return;}
        if (p[0] === 2 && p.length > 1) {
            // Inventory packets can grow as new slots are unlocked. Do not
            // mistake a partial or expanded list for a removal of PowerMill.
            const ids=Array.from(p.subarray(1));upgradeConfirm(ids);
            if(ids.includes(POWERMILL))power=true;
            if(ids.length>=inventory.length&&ids.length<=20)inventory=ids;
            manualUntil=Math.max(manualUntil,performance.now()+MANUAL_QUIET);
        } else if (p[0] === 8 && p.length >= 17) {
            const v = new DataView(p.buffer,p.byteOffset,p.byteLength);
            creatorFood=creatorFoodServer=v.getUint32(5,true);creatorFoodServerAt=performance.now();wood = v.getUint32(9,true); stone = v.getUint32(13,true);observeMillResources(performance.now());
        } else if (p[0] === 20) { const scan = scanPlayers(p,myId), now=performance.now();
            if (now-lastPlayerTick>1000) clearSince=null;
            nearby=scan?.count ?? null; playerDirections=scan?.directions ?? [];
            ({hadPlayers,clearSince}=clearState(nearby,now,{hadPlayers,clearSince}));
            if(scan)ownNameplateState={hat:scan.hat,globalId:scan.globalId};
            lastPlayerTick=now; ownPosition=scan&&validPeerPosition(scan.x,scan.y)?{x:scan.x,y:scan.y,hat:scan.hat,globalId:scan.globalId,clanId:scan.clanId}:null; heldItem=scan?.item ?? null; serverAim=scan ? [scan.angle,scan.angle] : null; snapshot++;
            secretLastScan=scan;
            if(scan&&secretAuthorized)creatorTimingPacket(now,document.hidden);else creatorTimingLast=null;
            updateMillTravel(now);observeManual(now);settleMill(now);
            creatorClown=!!scan?.clown;
            if(!scan||scan.directions.some(p=>p.distance<=250))secretModuleQuietSince=null;
            else if(secretModuleQuietSince===null)secretModuleQuietSince=now;
            secretApplyStaged();
            creatorDirectionFrame(scan,now);
            const finishingFood=creatorPending;
            if(finishingFood&&!finishingFood.manual)creatorRuntimePacket(finishingFood,scan,now);
            if(!finishingFood)creatorFrame(scan,now);
            if(secretModuleScope?.has('snapshot'))secretModuleScope.emit('snapshot',secretGameState());
            holdOneAdvance(now);publishPeerPosition(now);
            upgradeReplay();
            if(document.hidden&&now-backgroundServiceAt>=250){backgroundServiceAt=now;if(cfg.autoBuyHats)autoBuyHatTick(now);if(cfg.nexusPeers&&cfg.nexusBackground)peerTick();}
            if(!document.hidden){recordWinterPositions(now);publishPeerPosition(now);renderNexusArrows(now);renderPlayerArrow();syncUI();nxRankSchedule();}
            autoMill(); }
    }
    window.WebSocket = new Proxy(window.WebSocket, {
        construct(target,args,newTarget) {
            const socket = Reflect.construct(target,args,newTarget);
            bind(socket); return socket;
        }
    });
    WebSocket.prototype.send = function(data) {
        if(this===peerSocket)return originalSend.call(this,data);
        bind(this);
        const p = bytes(data);
        if(p&&this===ws&&creatorPointerDispatch?.socket===this)return creatorPointerPacket(this,p,data);
        if(p&&this===ws&&creatorPending){
            if(creatorQueueNativeSelection(creatorPending,p))return;
            if([0,2,14].includes(p[0])){
                // Explicit food selection or an upgrade still takes priority.
                // Never replay an obsolete deferred selection after cancellation.
                creatorPending.deferredSelection=null;
                creatorCancelFood(true);
            }
            else if([8,9,18,19,23].includes(p[0])){
                if(p[0]===9||p[0]===19){nativeAttackKind=p[0];attacking=true;if(p.length===3)aim=[p[1],p[2]];}
                else if(p[0]===8||p[0]===18){attacking=false;if(p.length===3)aim=[p[1],p[2]];}
                else autoAttacking=p.length>1?!!p[1]:!autoAttacking;
                return;
            }
        }
        if (p && this === ws && millJob) {
            if ((p[0]===0 || p[0]===2) && p.length===2) cancelMill(false);
            else if (p[0]===19 || p[0]===9 || p[0]===23 || p[0]===15 || (p[0]===6 && p[1]===0)) cancelMill(true);
        }
        // Cache native aim even when the decorative spin owns the idle angle.
        // Preserve the native attack payload and give actual attacks priority.
        if(p&&this===ws&&holdSpinActive&&!holdSpinBeforeNativePacket(p))return;
        const result = originalSend.call(this,this===ws?creatorDirectionPacket(p,upgradeAimPacket(p,data),performance.now()):data);
        if (p && this === ws) {
            if(p[0]===5&&p.length===2)noteNativeHatRequest(this,p[1],performance.now());
            if (p[0] === 14 && p.length === 2) {
                upgradeChosen(p[1]);
                if (p[1] === POWERMILL) power = true;
                if (p[1] === 14) power = false;
                // An upgrade can replace the selected weapon ID. Wait for fresh state.
                manualPriority();manualSelection={snapshot,expected:null,at:performance.now(),observed:null,stable:0};
                syncUI();
            }
            if ((p[0] === 0 || p[0] === 2) && p.length === 2){noteSelection(p[0],p[1]);holdOneManualSelection(p[0],p[1]);}
            if (p[0] === 13 && p.length === 3&&!creatorDirectionNativeSync) aim = [p[1],p[2]];
            if (p[0] === 19 || p[0] === 9) {nativeAttackKind=p[0];attacking = true;if(batchPending)batchPending.manual=true;holdOneManualAttack(true);}
            if (p[0] === 18 || p[0] === 8){attacking = false;holdOneManualAttack(false);}
            if (p[0] === 23) {autoAttacking = p.length>1 ? !!p[1] : !autoAttacking;if(batchPending)batchPending.manual=true;}
            if (p[0] === 6 && p.length === 2) {
                const next=p[1]&15;
                if(next&&next!==movement&&next!==lastAttemptMove){millFailures=0;retryAt=0;}
                movement=next;if(movement)queueMicrotask(autoMill);
            }
            if (p[0] === 15) {movement=0;lastAttemptMove=0;}
        }
        return result;
    };
    function blocked() {
        return document.hidden || editing() || opened ||
            ['homepage','pop-ui','hat-menu','clan-menu','chat-wrapper'].some(id => visible(get(id)));
    }
    // A settings/chat/shop overlay is not a game disconnect. Only manual
    // input needs keyboard focus. Autonomous actions retain their own guards.
    function automationBlocked(){
        return !alive||ws?.readyState!==1||
            ['pop-progress-loss','pop-disconnected','pop-kick','pop-error','pop-death'].some(id=>visible(get(id)));
    }
    // Synchronous placement and immediate restoration, based on the public
    // Dsync / Advanced Sploop placement routines and Socket API packet definitions.
    // The server still processes the selection and validates each placement.
    function cancelMill(restore=true) {
        const job=millJob;
        millJob=null;
        if(!job||!alive||ws?.readyState!==1)return;
        send(18);
        if(restore)send(2,job.restore);
        if(aim||job.aim)send(13,...(aim||job.aim));
    }
    function canMill() {
        return secretAuthorized && !!secretModule && typeof secretModule.runtime?.planPlacement==='function' && cfg.autoPowerMill && alive && power && !nxPadState?.buildType && !holdOneDown && !foodKeyDown && !isFoodItem(heldItem) && !automationBlocked() && !playersBlocked() &&
            !attacking && !autoAttacking && !manualSelection && heldItem!==null &&
            heldItem!==POWERMILL && !restorePending && !restoreFault && !batchPending &&
            performance.now()>=manualUntil && performance.now()>=retryAt && effectiveMillCount()<MILL_LIMIT &&
            performance.now()-lastPlayerTick<=1000 && ws?.readyState===1 && ws.bufferedAmount<2048 && !!movement;
    }
    function autoMill() {
        if(creatorPending||!canMill()||millJob||lastPlacedSnapshot===snapshot)return;
        const now=performance.now(),available=millAvailable(wood,stone,effectiveMillCount());
        if(available<1||!(aim||serverAim)||!ownPosition||!millTravel)return;
        const info=Object.freeze({now,movement,available,resourceAge:now-millResourceAt,
            position:Object.freeze({...ownPosition}),travel:Object.freeze({...millTravel}),
            previous:millLastTry?Object.freeze({...millLastTry}):null});
        const plan=creatorRuntimeCall('planPlacement',[info],null);
        // Keep only the bounded, validated transaction in the public host.
        if(!Array.isArray(plan)||!plan.length||plan.length>available||
            !plan.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(v=>Number.isInteger(v)&&v>=0&&v<=255)))return;
        const restore=heldItem, originalAim=(aim||serverAim).slice();
        if(!Number.isInteger(restore)||restore<0||restore>254)return;
        lastPlacedSnapshot=snapshot;lastAttemptMove=movement;
        const startedAt=performance.now();
        millLastTry={x:ownPosition.x,y:ownPosition.y};
        batchPending={at:startedAt,wood,stone,count:millCount,baseEstimate:effectiveMillCount(),attempts:plan.length,manual:false,resourceConfirmed:0,countConfirmed:0,lastAck:startedAt};
        millJob={restore,aim:originalAim};
        try{
            send(18);
            for(const direction of plan){
                // No timer or snapshot wait with the construction selected.
                send(2,POWERMILL);
                try{send(19,...direction);}
                finally{send(18);send(2,restore);send(13,...(aim||originalAim));}
            }
        }finally{
            millJob=null;
            // Do not mistake an intermediate server snapshot for the original item.
            restorePending={item:restore,aim:originalAim,at:startedAt,snapshot,stable:0,retries:0,lastRetry:startedAt};
        }
    }
    function pause() { stop(); cancelMill(); window.dispatchEvent(new Event('blur')); }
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
            nxSettingsSchedule();
        }
    }
    function toggleMenu() {
        if(typeof nxPadShopHeld==='function'&&nxPadShopHeld()&&!opened)return;
        const home = get('homepage'), gear = get('top-wrap-left');
        if (!home || visible(get('pop-progress-loss'))) return;
        if (visible(get('pop-ui'))) { if (visible(get('pop-settings'))) toggleSettings(); return; }
        if (!visible(home)) {
            pause(); opened = true; serverPlayPendingUntil=0; home.style.display = 'flex'; home.style.pointerEvents = 'auto';
            if (gear) { gearStyle = [gear.style.display,gear.style.pointerEvents]; gear.style.display = 'flex'; gear.style.pointerEvents = 'auto'; }
        } else if (opened) {
            opened = false; home.style.display = 'none';if(serverListPanel)serverListPanel.hidden=true;
            if (gear && gearStyle) [gear.style.display,gear.style.pointerEvents] = gearStyle;
        }
    }
    function toggleMill() { if(!secretAuthorized)return; cfg.autoPowerMill = !cfg.autoPowerMill; save(); if (!cfg.autoPowerMill) cancelMill(); else {millFailures=0;retryAt=0;millLastTry=null;} syncUI(); if (cfg.autoPowerMill) autoMill(); }
    const bindings = { menuKey:'Main menu', settingsKey:'Settings', millKey:'Auto PowerMill' };
    const actions = { menuKey:toggleMenu, settingsKey:toggleSettings, millKey:toggleMill };
    function keyLabel(code) { return code.replace(/^Key/,'').replace(/^Digit/,''); }
    function consume(e) { e.preventDefault(); e.stopImmediatePropagation(); }



    // Public server directory: Sploop++ documents GET /servers, r = region code, d[1] = population.
    const SERVER_REFRESH=5000;
    let liveCounts=new Map(), liveUpdated=0, liveFailure=false, liveBusy=false, liveNext=0, liveFailures=0;
    let serverListSignature='', serverListPanel=null, serverPlayPendingUntil=0;
    let nxServerToggle=null,nxServerExpanded=null,nxServerWasVisible=false;
    const knownCodes={
        sandbox:{'EU#1':['SFRA'],'EU#2':['SFRA2BIS'],'USA#1':['SCA'],'USA#2':['SCA2'],'AS#1':['SGP'],'AS#2':['SGP2'],'AS#3':['SGP3BIS']},
        classic:{'EU#1':['FRA1FFA'],'USA#1':['CA1FFA'],'AS#1':['SGP1FFA']},
        event:{'EU#1':['FR1EVENT'],'USA#1':['CA1EVENT']}
    };
    function decodeDirectory(data){
        if(!Array.isArray(data))throw Error('Invalid server directory');
        const result=new Map();
        for(const server of data){
            if(typeof server?.r!=='string'||!Array.isArray(server.d))continue;
            const raw=server.d[1];
            if(!(typeof raw==='number'||typeof raw==='string'&&/^\d+$/.test(raw)))continue;
            const count=Number(raw);
            if(Number.isSafeInteger(count)&&count>=0)result.set(server.r.toUpperCase(),count);
        }
        if(!result.size)throw Error('No valid server population');
        return result;
    }
    function optionInfo(option){
        const text=option.textContent.trim();
        const match=text.match(/^(.*?)\s+-\s*(\d+)\s*$/);
        return {name:match?match[1].trim():text,initial:match?Number(match[2]):null};
    }
    function regionId(option){
        return optionInfo(option).name.toUpperCase().match(/^(EU|USA|AS)#\d+/)?.[0]??null;
    }
    function modeFromOptions(options,activeMode=null){
        const ids=new Set(options.map(regionId).filter(Boolean));
        // Only Sandbox has numbered secondary regions in the current native list.
        if([...ids].some(id=>/#(?:2|3|[4-9]|\d{2,})$/.test(id)))return 'sandbox';
        if(activeMode)return activeMode;
        if(ids.size===3&&['EU#1','USA#1','AS#1'].every(id=>ids.has(id)))return 'classic';
        if(ids.size===2&&ids.has('EU#1')&&ids.has('USA#1'))return 'event';
        return null;
    }
    function currentMode(select=get('server-select')){
        const active=el=>el&&(el.classList.contains('dark-blue-button-3-active')||el.classList.contains('active')||el.getAttribute('aria-selected')==='true'||el.getAttribute('aria-pressed')==='true');
        const choices=[['sandbox',get('sandbox-mode')],['classic',get('ffa-mode')],['event',get('event-mode')||get('battleroyale-mode')]];
        const selected=choices.filter(([,el])=>active(el));
        return modeFromOptions([...(select?.options||[])],selected.length===1?selected[0][0]:null);
    }
    function populationFor(option,mode,counts){
        // Native option values can be numeric indices, not API server IDs.
        const fields=[option.value,...Object.values(option.dataset||{})];
        const keys=fields.flatMap(v=>String(v).toUpperCase().split(/[^A-Z0-9]+/));
        const exact=[...new Set(keys.filter(k=>counts.has(k)))];
        if(exact.length===1)return counts.get(exact[0]);
        if(exact.length>1)return null;
        const id=regionId(option);
        const candidates=knownCodes[mode]?.[id]||[];
        const matched=candidates.filter(k=>counts.has(k));
        return matched.length===1?counts.get(matched[0]):null;
    }
    // Preferred starting server. Run once per page, never during a life or
    // after PLAY, and never override a subsequent manual choice.
    let preferredDone=false, preferredManual=false, preferredModeAt=0, preferredGesture=null;
    let preferredStarted=0;
    function preferredSafe(){
        const select=get('server-select');
        return cfg.preferFrankfurt&&!preferredDone&&!preferredManual&&!alive&&!opened&&!document.hidden&&!nxConnectionBusy()&&
            visible(get('homepage'))&&visible(select)&&!visible(get('pop-ui'))&&
            !!select?.selectedOptions?.[0]?.textContent?.trim();
    }
    function choosePreferredServer(options,counts,current,mode,region,useInitial=false){
        const eligible=options.filter(o=>!o.disabled&&o.value&&regionId(o)&&(region==='any'||regionId(o).startsWith(region+'#')));
        const rows=eligible.map(o=>({option:o,count:useInitial?optionInfo(o).initial:populationFor(o,mode,counts)}));
        // Require comparable counts for all Frankfurt options; no guessing.
        if(!rows.length||rows.some(r=>r.count===null))return null;
        rows.sort((a,b)=>b.count-a.count||Number(b.option.value===current)-Number(a.option.value===current)||regionId(a.option).localeCompare(regionId(b.option)));
        return rows[0].option;
    }
    function applyPreferredServer(){
        if(nxGlobalDefaultsPending&&stored.preferredServerMode===undefined)return;
        if(!preferredSafe())return;
        const now=Date.now(), select=get('server-select');
        if(!preferredStarted)preferredStarted=now;
        const wanted=cfg.preferredServerMode;
        if(currentMode(select)!==wanted){
            const mode=wanted==='sandbox'?get('sandbox-mode'):wanted==='classic'?get('ffa-mode'):(get('event-mode')||get('battleroyale-mode'));
            if(!mode||!visible(mode)||mode.disabled)return;
            if(preferredModeAt)return;
            preferredModeAt=now;
            preferredGesture=mode;
            try{noteServerSwitch();mode.click();}finally{preferredGesture=null;}
            return;
        }
        // Allow the native mode change to finish repopulating its options.
        if(preferredModeAt&&now-preferredModeAt<2200)return;
        const options=[...select.options];
        const fresh=liveUpdated>0&&!liveFailure&&now-liveUpdated<15000;
        let target=fresh?choosePreferredServer(options,liveCounts,select.value,wanted,cfg.preferredServerRegion):null;
        if(!target&&now-preferredStarted>=12000)target=choosePreferredServer(options,liveCounts,select.value,wanted,cfg.preferredServerRegion,true);
        if(!target)return;
        // Don't interfere with native disabled state during loading.
        if(select.disabled&&(!lockOwned.has(select)||lockOwned.get(select)))return;
        preferredDone=true;
        if(target.value!==select.value){
            const wasDisabled=select.disabled;
            preferredGesture=select;
            try{
                if(wasDisabled)select.disabled=false;
                select.value=target.value;
                if(cfg.serverLock){lockedSelect=select;lockedSelection=target.value;}
                noteServerSwitch();select.dispatchEvent(new Event('change',{bubbles:true}));
            }finally{
                preferredGesture=null;
                if(wasDisabled&&cfg.serverLock)select.disabled=true;
            }
        }
        syncServerLock();renderServerList();
    }
    // A real user gesture has priority, including PLAY before the initial poll completes.
    window.addEventListener('pointerdown',e=>{
        if(!e.isTrusted||!(e.target instanceof Element))return;
        if(e.target.closest('#play,#server-select,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode,#aio-live-servers,#aio-server-lock-home'))preferredManual=true;
    },true);
    window.addEventListener('keydown',e=>{
        if(e.isTrusted&&e.target instanceof Element&&e.target.closest('#play,#server-select,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode,#aio-live-servers,#aio-server-lock-home')&&['Enter',' ','ArrowUp','ArrowDown'].includes(e.key))preferredManual=true;
    },true);
    // Hide synchronously on PLAY, before the native click handler starts the
    // connection. In-flight directory responses must not reopen the panel.
    function hideServerListForPlay(now=performance.now()){
        preferredManual=true;
        serverPlayPendingUntil=now+15000;
        if(serverListPanel)serverListPanel.hidden=true;
        if(nxServerToggle)nxServerToggle.hidden=true;
    }
    window.addEventListener('click',e=>{
        if(e.target instanceof Element&&e.target.closest('#play'))hideServerListForPlay();
    },true);
    function serverListVisible(now=performance.now()){
        const home=get('homepage'),select=get('server-select'),homeVisible=visible(home);
        if(serverPlayPendingUntil){
            if(!homeVisible||(alive&&!opened))serverPlayPendingUntil=0;
            else{
                // Recover a failed/cancelled join only if the native PLAY
                // button is available again. Never show during active loading.
                const play=get('play');
                if(now<serverPlayPendingUntil||!visible(play)||play.disabled||play.getAttribute('aria-disabled')==='true')return false;
                serverPlayPendingUntil=0;
            }
        }
        return cfg.liveServers&&(!alive||opened)&&homeVisible&&visible(select)&&!visible(get('pop-ui'))&&!!select?.selectedOptions?.[0]?.textContent?.trim();
    }
    async function refreshServerDirectory(){
        if(liveBusy||document.hidden||(!serverListVisible()&&!preferredSafe())||Date.now()<liveNext)return;
        liveBusy=true;liveNext=Date.now()+SERVER_REFRESH;
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),8000);
        try{
            const response=await fetch('https://sploop.io/servers',{cache:'no-store',credentials:'omit',signal:controller.signal});
            if(!response.ok)throw Error('Directory HTTP '+response.status);
            liveCounts=decodeDirectory(await response.json());
            liveUpdated=Date.now();liveFailure=false;liveFailures=0;
        }catch{
            liveFailure=true;liveFailures++;
            liveNext=Date.now()+Math.min(60000,SERVER_REFRESH*2**Math.min(liveFailures,4));
        }finally{
            clearTimeout(timer);liveBusy=false;applyPreferredServer();renderServerList();
        }
    }
    function nxServerLayout(v,rect,mobile,expanded){
        const gap=8,spaceRight=v.x+v.w-8-rect.right-gap,spaceLeft=rect.left-gap-v.x-8;
        const space=Math.max(spaceRight,spaceLeft),side=space>=192;
        const width=Math.min(252,side?space:v.w-16);
        const x=side?(spaceRight>=spaceLeft?rect.right+gap:rect.left-gap-width):v.x+(v.w-width)/2;
        return {open:expanded===null?(!mobile||side):expanded,modal:!side,width,x,y:side?Math.max(v.y+8,rect.top):v.y+8};
    }
    function nxServerTogglePanel(){
        nxServerExpanded=serverListPanel?.hidden!==false;
        preferredManual=true;renderServerList();
        if(nxServerExpanded)void refreshServerDirectory();
    }
    function nxServerCanSelect(native,value,locked,shown){
        return !!native&&!locked&&!native.disabled&&shown&&native.value!==value&&Array.from(native.options).some(o=>o.value===value&&!o.disabled);
    }
    function nxServerSelect(value){
        const native=get('server-select');
        if(nxConnectionBusy()||!nxServerCanSelect(native,value,cfg.serverLock,serverListVisible()))return false;
        preferredManual=true;noteServerSwitch();
        native.value=value;native.dispatchEvent(new Event('change',{bubbles:true}));
        if(nxMobileIsTouch())nxServerExpanded=false;
        renderServerList();return true;
    }
    function nxServerCreateToggle(){
        if(nxServerToggle||!document.body)return;
        nxServerToggle=document.createElement('button');nxServerToggle.type='button';nxServerToggle.id='nx-server-toggle';nxServerToggle.textContent='Servers';nxServerToggle.hidden=true;
        nxServerToggle.title='Show available servers and player counts';nxServerToggle.setAttribute('aria-controls','aio-live-servers');nxServerToggle.setAttribute('aria-expanded','false');
        nxServerToggle.addEventListener('click',nxServerTogglePanel);
        for(const t of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend'])nxServerToggle.addEventListener(t,e=>e.stopPropagation());
        document.body.append(nxServerToggle);
    }
    function renderServerList(){
        if(!serverListVisible()){
            if(serverListPanel)serverListPanel.hidden=true;
            if(nxServerToggle)nxServerToggle.hidden=true;
            if(nxServerWasVisible){nxServerExpanded=null;nxServerWasVisible=false;}
            return;
        }
        nxServerWasVisible=true;
        const select=get('server-select');
        if(!serverListPanel){
            const style=document.createElement('style');style.id='aio-live-server-style';
            style.textContent='#aio-live-servers{position:fixed;z-index:10000;width:252px;max-width:calc(100vw - 20px);padding:13px;background:#222c33;color:#e8eef0;border:1px solid #4c5a62;border-radius:12px;box-shadow:0 12px 30px #0003;font:13px/1.4 system-ui,Arial,sans-serif;box-sizing:border-box;text-align:left;text-shadow:none}#aio-live-servers[hidden]{display:none!important}#aio-live-servers header{display:flex;align-items:center;justify-content:space-between;font-weight:650;font-size:14px;padding:0 2px 8px}#aio-live-servers .aio-live-label{font-size:10px;font-weight:500;color:#aab8bf}#aio-live-servers .aio-server-rows{display:grid;gap:4px;overflow:auto;max-height:42vh}#aio-live-servers .aio-server-row{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;margin:0;padding:8px 9px;border:1px solid transparent;border-radius:6px;background:#35424a;color:#e8eef0;font:500 12px/1.35 system-ui,Arial,sans-serif;text-align:left;box-sizing:border-box;cursor:pointer;text-shadow:none;box-shadow:none}#aio-live-servers .aio-server-row[aria-current=true]{border-color:#92b5c7;background:#40545c}#aio-live-servers .aio-server-row:disabled{opacity:1;cursor:default}#aio-live-servers .aio-server-row:not(:disabled):hover{border-color:#92b5c7}#aio-live-servers .aio-server-count{color:#c6e0e8;font-variant-numeric:tabular-nums;font-weight:700;flex:none}#aio-live-servers footer{font:11px/1.4 system-ui,Arial,sans-serif;color:#aab8bf;margin-top:8px;display:flex;justify-content:space-between;gap:6px}';
            style.textContent+=`
                #nx-server-toggle{position:fixed;z-index:2147483640;right:calc(10px + env(safe-area-inset-right,0px));top:calc(10px + env(safe-area-inset-top,0px));min-height:44px;padding:8px 14px;border:1px solid #8199a6;border-radius:8px;background:#29333b;color:#e8eef0;font:650 13px system-ui;cursor:pointer;touch-action:manipulation;pointer-events:auto}
                #nx-server-toggle[hidden],#aio-live-servers[hidden]{display:none!important}
                #aio-live-servers{z-index:2147483641;pointer-events:auto;overscroll-behavior:contain}
                #aio-live-servers header{gap:7px;align-items:center}
                #aio-live-servers header>span:first-child{margin-right:auto}
                #aio-live-servers .nx-server-control{border:1px solid #627783;border-radius:6px;background:#35424a;color:#e8eef0;min-height:32px;padding:5px 8px;font:600 12px system-ui;cursor:pointer;touch-action:manipulation}
                #aio-live-servers .nx-server-control[data-locked=true]{color:#ffe0b6;border-color:#d8aa75}
                #aio-live-servers .aio-server-row:disabled{opacity:.63}
                #aio-live-servers .aio-server-row[aria-current=true]{opacity:1}
                #aio-live-servers .aio-live-status{margin:0;font:11px system-ui}
                #aio-live-servers .aio-live-status:empty{display:none}
                html.nx-mobile #aio-live-servers .nx-server-control{min-height:44px}
                html.nx-mobile #aio-live-servers .aio-server-row{touch-action:manipulation}
            `;
            (document.head||document.documentElement).append(style);
            serverListPanel=document.createElement('section');serverListPanel.id='aio-live-servers';
            serverListPanel.setAttribute('aria-label','Server list');
            serverListPanel.innerHTML='<header><span>Servers</span><button type="button" class="nx-server-control" data-nx-server-lock></button><button type="button" class="nx-server-control" data-nx-server-close aria-label="Close server list" title="Close">×</button></header><div class="aio-server-rows"></div><footer class="aio-live-status"></footer>';
            serverListPanel.querySelector('[data-nx-server-lock]').addEventListener('click',()=>{preferredManual=true;setServerLock(!cfg.serverLock);renderServerList();});
            serverListPanel.querySelector('[data-nx-server-close]').addEventListener('click',()=>{nxServerExpanded=false;renderServerList();});
            document.body.append(serverListPanel);
            for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend'])serverListPanel.addEventListener(type,e=>e.stopPropagation());
        }
        nxServerCreateToggle();
        const mobile=document.documentElement.classList.contains('nx-mobile')||nxMobileIsTouch(),vv=window.visualViewport;
        const v={x:vv?.offsetLeft||0,y:vv?.offsetTop||0,w:vv?.width||innerWidth,h:vv?.height||innerHeight};
        const card=get('game-middle-main')||select.closest('.aio-home-card')||select.parentElement||select;
        const layout=nxServerLayout(v,card.getBoundingClientRect(),mobile,nxServerExpanded);
        nxServerToggle.hidden=false;nxServerToggle.setAttribute('aria-expanded',String(layout.open));
        serverListPanel.hidden=!layout.open;
        if(!layout.open)return;
        const lock=serverListPanel.querySelector('[data-nx-server-lock]');
        setText(lock,cfg.serverLock?'Unlock':'Lock');lock.dataset.locked=String(cfg.serverLock);
        lock.title=cfg.serverLock?'Unlock server switching':'Prevent accidental server switching';
        lock.setAttribute('aria-pressed',String(cfg.serverLock));
        const mode=currentMode(select);
        const rows=[...select.options].filter(o=>optionInfo(o).name&&o.value&&!o.disabled).map(o=>{
            const info=optionInfo(o);
            const count=populationFor(o,mode,liveCounts);
            return {value:o.value,name:info.name,count:count??info.initial,live:count!==null,selected:o===select.selectedOptions[0]};
        });
        const signature=JSON.stringify([rows,cfg.serverLock,select.disabled]);
        if(signature!==serverListSignature){
            serverListSignature=signature;
            const list=serverListPanel.querySelector('.aio-server-rows');list.replaceChildren();
            for(const row of rows){
                const btn=document.createElement('button');btn.type='button';btn.className='aio-server-row';
                btn.disabled=cfg.serverLock||select.disabled;btn.setAttribute('aria-current',String(row.selected));btn.title=cfg.serverLock?'Unlock to switch servers':row.name;
                const label=document.createElement('span');label.textContent=row.name;
                const count=document.createElement('span');count.className='aio-server-count';count.textContent=row.count===null?'—':String(row.count)+(row.live?'':'*');
                count.title=row.live?'Latest population from the server directory':'Original menu count; may be outdated';
                btn.append(label,count);
                btn.addEventListener('click',()=>nxServerSelect(row.value));
                list.append(btn);
            }
        }
        const status=cfg.serverLock?'Unlock to change server':select.disabled?'Waiting for game':liveFailure?'Counts may be outdated':!liveUpdated?'Loading counts…':'';
        const footer=serverListPanel.querySelector('.aio-live-status');setText(footer,status);
        footer.title='Live counts refresh every 5 seconds. An asterisk marks a native count that may be outdated.';
        serverListPanel.style.width=layout.width+'px';
        serverListPanel.style.maxHeight=Math.max(100,v.h-16)+'px';
        const height=serverListPanel.offsetHeight;
        serverListPanel.style.left=Math.max(v.x+8,Math.min(layout.x,v.x+v.w-layout.width-8))+'px';
        serverListPanel.style.top=Math.max(v.y+8,Math.min(layout.y,v.y+v.h-height-8))+'px';
    }


    // Slate Canvas HUD. The game draws much of its HUD into game-canvas.
    // Only restyle screen-aligned UI-sized panels and named UI assets.
    // Never change draw coordinates, gameplay data, input, or world textures.
    let hudPlaying=false;
    const hudStats={calls:0,rectangles:0,images:0,text:0,zones:{},assets:new Set(),canvases:new Set(),styles:new Set(),contexts:new Set(),spritePanels:0,path2D:0,resourcePanels:0,cachedPanels:0,textSprites:0,unmatched:new Set()};
    function updateHudVisibility(){
        const home=get('homepage');
        hudPlaying=!!home&&(home.style.display==='none'||getComputedStyle(home).display==='none');
    }
    // Asset families documented by Visual Extension, Sploop.io Plus and
    // Crystall Texture. Do not treat entity/weapon textures as UI backgrounds.
    function hudAssetKind(source){
        const path=String(source||'').split(/[?#]/)[0].toLowerCase();
        const name=path.split('/').pop();
        if(/^inv_(?:background|bg|frame|slot|button)(?:[_.-]|$)/.test(name))return 'panel';
        if(/\/img\/items\//.test(path)||/^inv_/.test(name))return 'item';
        if(/(?:^|_)resource(?:_|\.|$)/.test(name)||/^(?:food|wood|stone|gold)_icon\./.test(name))return 'resource';
        if(/(?:^|_)skull(?:_|\.|$)/.test(name))return 'kill';
        if(/^(?:ui_)?(?:mini_?map|map)(?:_|\.|$)/.test(name))return 'map';
        if(/^(?:ui_)?(?:leaderboard|slot|age_bar|xp_bar|tooltip|button)(?:_|\.|$)/.test(name))return 'panel';
        if(/^ui_/.test(name)||/\/img\/ui\//.test(path))return 'ui';
        return null;
    }
    function hudTextKind(text,b,W,H){
        if(!b)return null;
        const label=String(text).trim(),center=Math.abs(b.x+b.w/2-W/2);
        if(/^\d+(?:[.,]\d+)?\s*ms$/i.test(label)&&b.x<.18*W&&b.y<.14*H)return 'ping';
        if(/^AGE\s*[: ]?\s*\d+$/i.test(label)&&b.y>.62*H&&center<.21*W)return 'age';
        if(/^CHOOSE\s+ITEM$/i.test(label)&&b.y<.36*H&&center<.22*W)return 'choose';
        if((/^(?:you\s+(?:have\s+)?(?:killed|eliminated|defeated|slain)\b)/i.test(label)||
            /\b(?:boss|fallen\s+knight|mammoth|dragon|golden\s+cow)\b.*\b(?:spawn(?:ed|s|ing)?|respawn(?:ed|s|ing)?|slain|killed|defeated|dead|appeared|alive|fallen|returned)\b/i.test(label)||
            /\b(?:spawn(?:ed|s|ing)?|respawn(?:ed|s|ing)?|slain|killed|defeated|dead|appeared|returned)\b.*\b(?:boss|fallen\s+knight|mammoth|dragon|golden\s+cow)\b/i.test(label)||
            /^(?:new|next)\s+boss\b/i.test(label))&&center<.34*W&&b.y<.62*H)return 'notice';
        return null;
    }
    function hudZone(b,W,H){
        if(!b||W<=0||H<=0)return null;
        const {x,y,w,h}=b, right=x+w, bottom=y+h;
        const nw=w/H, nh=h/H;
        if(w<=0||h<=0||x<-.01*W||y<-.01*H||right>1.015*W||bottom>1.015*H)return null;
        if(right>=W-.06*H&&y<=.18*H&&nw>=.15&&nw<=.45&&nh>=.13&&nh<=.55)return 'leaderboard';
        if(right>=W-.30*H&&x>W-.48*H&&y<.09*H&&nw>=.025&&nw<=.09&&nh>=.025&&nh<=.09&&nw/nh>.65&&nw/nh<1.6)return 'toolbar';
        if(x<=.055*H&&bottom>=H-.055*H&&nw>=.07&&nw<=.24&&nh>=.07&&nh<=.24&&nw/nh>.65&&nw/nh<1.6)return 'minimap';
        if(right>=W-.06*H&&y>=.58*H&&nw>=.04&&nw<=.32&&nh>=.012&&nh<=.095&&nw/nh>=1.25)return 'resource';
        // Four-by-four minimap cells. Require the exact bottom-left area.
        if(x>=0&&right<=.20*H&&y>=H-.20*H&&nw>=.014&&nw<=.065&&nh>=.014&&nh<=.065&&nw/nh>.75&&nw/nh<1.3)return 'mapCell';
        if((y>=.70*H||y<=.12*H)&&x>=W*.035&&right<=W*.965&&nw>=.028&&nw<=.16&&nh>=.028&&nh<=.16&&nw/nh>.72&&nw/nh<1.38)return y<=.12*H?'upgrade':'slot';
        if(y>=.68*H&&bottom<=H-.035*H&&nw>=.12&&nw<=.70&&nh>=.004&&nh<=.042&&Math.abs(x+w/2-W/2)<.06*W)return 'xp';
        if(y<=.25*H&&Math.abs(x+w/2-W/2)<.15*W&&nw>=.18&&nw<=1.05&&nh>=.018&&nh<=.11&&nw/nh>=3)return 'notice';
        // Item hover cards can extend beyond the inventory row and screen edges.
        if((y<=.37*H||y>=.43*H)&&x>=-.01*W&&right<=1.015*W&&nw>=.08&&nw<=.72&&nh>=.045&&nh<=.28&&nw/nh>=.85&&nw/nh<=6)return 'tooltip';
        return null;
    }
    function hudAssetZone(kind,b,W,H){
        if(!b||!kind||!W||!H)return null;
        const {x,y,w,h}=b,r=x+w,d=y+h;
        if(w<=0||h<=0||x<-.01*W||r>W+.02*H||y<-.01*H||d>H+.02*H)return null;
        const size=Math.max(w,h)/H, ratio=w/h;
        if(kind==='item'&&size>=.025&&size<=.16&&ratio>.65&&ratio<1.5&&x>=W*.035&&r<=W*.965){
            if(y>=.79*H)return 'slot';
            if(y<.15*H)return 'upgrade';
        }
        if(kind==='resource'&&x>=W-.25*H&&y>=.57*H&&size>=.012&&size<=.13)return 'resourceIcon';
        if(kind==='kill'&&x>=W-.16*H&&y<.57*H&&size<=.10)return 'killIcon';
        if(kind==='map'&&x<.045*H&&d>=H-.06*H&&size<=.25)return 'minimap';
        return hudZone(b,W,H);
    }
    function hudBounds(matrix,x,y,w,h){
        if(!matrix||Math.abs(matrix.b)>1e-5||Math.abs(matrix.c)>1e-5||matrix.a<=0||matrix.d<=0||![x,y,w,h].every(Number.isFinite))return null;
        return {x:x*matrix.a+matrix.e,y:y*matrix.d+matrix.f,w:w*matrix.a,h:h*matrix.d};
    }
    function hudColor(value){
        if(typeof value!=='string')return null;
        if(/^#[\da-f]{3,4}$/i.test(value))value='#'+value.slice(1).split('').map(v=>v+v).join('');
        if(/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value)){
            return [parseInt(value.slice(1,3),16),parseInt(value.slice(3,5),16),parseInt(value.slice(5,7),16),value.length===9?parseInt(value.slice(7,9),16)/255:1];
        }
        const m=value.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(?:,\s*(\d*\.?\d+)\s*)?\)$/i);
        return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null;
    }
    function hudPaint(zone,style,stroke){
        const c=hudColor(style);
        if(!c||c[3]===0)return null;
        const [r,g,b,a]=c, max=Math.max(r,g,b),min=Math.min(r,g,b);
        const neutral=max-min<=34,olive=g>=r-12&&r>=b-8&&g-b<=80&&max<=160;
        const translucent=a<.9;
        if(zone==='mapCell'){
            // Keep snow, sand, water and markers distinguishable. Only tint the
            // neutral/olive cell background or dark grid stroke.
            if(stroke&&max<125&&max-min<70)return '#53636c';
            if(!stroke&&olive&&max<120)return '#35424a';
            return null;
        }
        if(zone==='tooltip'||zone==='notice'){
            // Only the native brown hover-card palette; don't recolor arbitrary world shapes.
            if(r>g+4&&g>=b-5&&r-b>=7&&r-b<=80&&max>=40&&max<=155)return stroke?'#4c5a62':'#29333b';
            if(zone==='notice'&&(neutral||olive)&&max<=140)return '#29333b';
            return null;
        }
        if(zone==='xp'){
            // Preserve the actual progress width and separate fill from its track.
            if(r>g*1.09&&r>b*1.09&&max<170)return '#35424a';
            if(r>=150&&g>=90&&b<r*.8)return '#e9a365';
            if((neutral||olive)&&max<145)return stroke?'#4c5a62':'#35424a';
            if(g>r*1.15&&g>b*1.15&&max>120)return '#92b5c7';
            return null;
        }
        if(stroke&&((neutral||olive)&&max<=155))return '#596a73';
        if(!stroke&&((neutral||olive)&&max<=160||translucent&&max<115)){
            return zone==='slot'||zone==='upgrade'?'rgba(53,66,74,.92)':'rgba(34,44,51,.91)';
        }
        return null;
    }
    const NX_TOOLTIP_LABELS=new Set(["wood wall","a sturdy wall","stone wall","spike","spikes","wood spike","stone spike","trap","boost pad","heal pad","turret","windmill","powermill","platform","roof","bed","food","cookie","apple","sword","hammer","axe","spear","katana","naginata","great sword","great axe","bow","crossbow","shield","wood","stone","gold","diamond","ruby","damage","health","speed","range"]);
    function nxCanvasTooltipLabel(text,b,regions){
        if(typeof text!=='string'||!b||nxHudLanguage()==='en')return text;
        const name=text.trim().replace(/\s+\d+\s*\/\s*\d+$/,'').replace(/\.$/,'').toLowerCase();
        if(!NX_TOOLTIP_LABELS.has(name))return text;
        if(!regions.some(r=>b.x>=r.x-2&&b.x<=r.x+r.w+2&&b.y>=r.y-2&&b.y<=r.y+r.h+3))return text;
        return nxLangText(text);
    }
    function nativeTooltipColor(style){
        const c=hudColor(style);
        if(!c||c[3]<.85)return false;
        const [r,g,b]=c;
        return Math.abs(r-79)<=5&&Math.abs(g-63)<=5&&Math.abs(b-59)<=5&&r-g>=10&&r-g<=24&&g-b>=0&&g-b<=12;
    }
    function tooltipDrawCandidate(b,W,H,hover){
        if(!hover||W<=0||H<=0||hover.x<0||hover.x>W||hover.y<0||hover.y>H)return false;
        if(hover.y>H*.20&&hover.y<H*.76)return false;
        // Exact-color fallback for Path2D shapes whose geometry is unavailable.
        if(!b)return true;
        if(b.w<.065*H||b.h<.035*H||b.w>.78*H||b.h>.30*H||b.w/b.h<.85||b.w/b.h>7)return false;
        if(b.x<-.02*W||b.x+b.w>1.02*W||b.y<-.02*H||b.y+b.h>1.02*H)return false;
        return hover.x>=b.x-.09*H&&hover.x<=b.x+b.w+.09*H&&Math.min(Math.abs(hover.y-b.y),Math.abs(hover.y-b.y-b.h))<.24*H;
    }
    let hudHover=null;
    window.addEventListener('pointermove',e=>{hudHover={x:e.clientX,y:e.clientY};},{capture:true,passive:true});
    window.addEventListener('blur',()=>{hudHover=null;});
    document.addEventListener('pointerout',e=>{if(!e.relatedTarget)hudHover=null;});

    // Winter hat cosmetics: bundled image data, no additional network requests.
    const WINTER_HAT_SKINS=Object.freeze([{"id":"original","label":"Original","src":"data:image/webp;base64,UklGRooDAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSAIBAAARL6CgbRsWF9LfIiLAjwM3kiQ5ypzAP+kjfbk+av1T8//HcDvdAx+I6P8EyA9nTpdFP43HWb8Lh3kl8Cpdz2nbREl7JE5uoW5qzpD4vueM0aSxIAw2jZmXxhZ6IKodcsY0BypCD8iEBeSMRURmSDNkdJuxHKgUL4AtoQQehN50uS0+lVJPli0nWM6c+He9V8wtW0ou1spNFkbMTBNDe9ODEkyyMKJtZARbtRBONhndHoQeOBNKoHKTBSuQEcuRCcuArcJRwAkLQKV4D5wJBfDAjuJ0FHQAYibwCHSCD6bYCPGRiPt9I9TUSdjnxIZWJXKazCtB+I+VwkFeqrEV17qW/wRWUDggYgIAALAOAJ0BKkAAQAA/EXyzU6wnpKKoG/wBgCIJZwDTZr4IcVW46KcfKp27Td4pwqoI23mrm6GpoxfrbDhqWKwfEXknRUZPxvd7A68Q2ylF8u24kbvwOIKYlIOgUlk33jUDpXIcMbm4iO+2aLbk4hV10Y+jBCCiDA3RAu9BOo6jAAD++2mtW9JQq0KDZSpOon9Tp5il61RLLkYF7V134AcOB5ycdVnR6E2HRUVvPDlp2HhVlq0I8lXmOMFsywv7YPZkYEbYMM1v3OtbSU3qbrIk3KCHhgto4yZayjz3W+SOFh1gc82WXByjajmfjohuuty09+NAAIHFvm7K9Nvpf/VbabepZQw4VmQpnpqTq6m21BBDrJzXoc+wirSj/PktYarqXYsOv1uvFssGufdAmw9HRiSrMSbaxw/6TIS0wne9wMhxE+CHaHGbZTUNM/hqwVCBixyUID2rezJIYGXJni68K4rghipEncPLcqSM4JmzbIYu7HxyEyDrK2xMiQoT5ZFcpKk6aVSROIuW9EOQxC9V6ppwZNhDHwFfQf3pAfwa8cN70MbsGwI3VMP9PaVmGHL3LmU5gZvj39cHOV6NmRlWLqAvBLrrVHw1S5sUbLHCCxhEOfmDpg4SZ8FbuoRGBwJm5DDwv58na0520LG+AmLwd1q87TKXvT27gItgdEH2zBMc20vip8vgEjnOeRkQIAuJAP64cvq7da51t9zERHTpAbAs8rHjUSvhMiKxS1HHoIGsabU0QnbTWoxjmCkb2jdSmwmx4XRl06ce1TBeCmRPau5BAhEl/BlvV4f9CcMBslp+AAA="},{"id":"face-cozy-knit","label":"Cozy Knit","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Ccircle%20cx%3D%2235%22%20cy%3D%22128%22%20r%3D%2222%22%20fill%3D%22%23eff4f7%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%23d7e8f4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%23d7e8f4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23e7cdb5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M98%2054Q31%2054%2036%20128Q31%20202%2098%20202L113%20172Q72%20155%2072%20128Q72%20101%20113%2084Z%22%20fill%3D%22%23619bc2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M54%2094L70%20100M50%20128H70M54%20162L70%20156%22%20fill%3D%22none%22%20stroke%3D%22%23d7edf7%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-frosty","label":"Frosty Friend","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M75%2064L51%2025%2032%2043%2039%2084Z%22%20fill%3D%22%239ed5e4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M75%20192L51%20231%2032%20213%2039%20172Z%22%20fill%3D%22%239ed5e4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%23f0f3f5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%23f0f3f5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23f0f3f5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M75%2059Q42%2080%2043%20128Q42%20176%2075%20197L92%20176Q65%20128%2092%2080Z%22%20fill%3D%22%2376a8cc%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20transform%3D%22translate(62%20128)%22%3E%3Cg%20transform%3D%22rotate(0)%22%3E%3Cpath%20d%3D%22M0%20-19V19%20M-7%20-13L0%20-6%207%20-13%20M-7%2013L0%206%207%2013%22%20fill%3D%22none%22%20stroke%3D%22%23eafaff%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3Cg%20transform%3D%22rotate(60)%22%3E%3Cpath%20d%3D%22M0%20-19V19%20M-7%20-13L0%20-6%207%20-13%20M-7%2013L0%206%207%2013%22%20fill%3D%22none%22%20stroke%3D%22%23eafaff%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3Cg%20transform%3D%22rotate(120)%22%3E%3Cpath%20d%3D%22M0%20-19V19%20M-7%20-13L0%20-6%207%20-13%20M-7%2013L0%206%207%2013%22%20fill%3D%22none%22%20stroke%3D%22%23eafaff%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.85,"anchorX":0.47265625,"anchorY":0.5}}]);

    const NX_HAT_FAMILIES=[
        [1,'Bush Hat','#447b42','#a2d575','#183f31','leaf'],
        [2,'Berserker Gear','#a43b34','#ffbd6d','#381b26','fang'],
        [3,'Jungle Gear','#2d8b67','#e0dc83','#173e3d','vine'],
        [4,'Crystal Gear','#7065d5','#bdf5ff','#29265c','crystal'],
        [5,'Spike Gear','#687d91','#f1b6a1','#253140','spike'],
        [6,'Immunity Gear','#d4bd7d','#ffffff','#51452b','shield'],
        [7,'Boost Hat','#2367b9','#80edff','#173257','bolt'],
        [8,'Apple Hat','#c43851','#ffce97','#512333','apple'],
        [9,'Scuba Gear','#156d88','#6df4e9','#153345','wave'],
        [10,'Hood','#6f4a8f','#cfbaff','#2c2342','moon'],
        [11,'Demolist','#b86b2e','#ffd86a','#422c25','flame'],
        [14,'Winter Hat','#678da9','#e4faff','#283e5b','snow']
    ];

    // Happy Face-inspired collection: exactly two original AI SVG sprites per hat.
    const nxHatCatalog=new Map([[1,[{"id":"face-leaf-buddy","label":"Leaf Buddy","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M76%2078Q20%2067%2034%2031Q78%2025%2099%2070Z%22%20fill%3D%22%23549a51%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M66%20163Q22%20175%2033%20218Q72%20227%2091%20184Z%22%20fill%3D%22%23549a51%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2265%22%20r%3D%2218%22%20fill%3D%22%2383b85b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22191%22%20r%3D%2218%22%20fill%3D%22%2383b85b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2051Q151%2043%20170%2063Q199%2069%20196%20102Q215%20128%20195%20151Q199%20185%20166%20194Q142%20218%20113%20201Q84%20210%2066%20183Q34%20179%2040%20148Q21%20124%2043%20100Q38%2070%2070%2067Q91%2043%20121%2051Z%22%20fill%3D%22%2383b85b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M61%2091L72%2082%20M60%20169L73%20178%22%20fill%3D%22none%22%20stroke%3D%22%23538345%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%2268%22%20cy%3D%22126%22%20r%3D%226%22%20fill%3D%22%23dbe6a0%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-mushroom-buddy","label":"Mushroom Buddy","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M116%2046Q39%2041%2025%20113Q23%20157%2055%20190L86%20165%2080%2081Z%22%20fill%3D%22%23c95755%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2269%22%20r%3D%2217%22%20fill%3D%22%23eadbb7%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22187%22%20r%3D%2217%22%20fill%3D%22%23eadbb7%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23eadbb7%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M116%2050Q47%2039%2034%20101Q24%20128%2042%20152Q35%20171%2055%20187Q85%20175%2078%20145Q66%20127%2080%20105Q94%2084%20116%2050Z%22%20fill%3D%22%23ce635b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%2254%22%20cy%3D%2299%22%20r%3D%2210%22%20fill%3D%22%23fff0d4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%2260%22%20cy%3D%22153%22%20r%3D%228%22%20fill%3D%22%23fff0d4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.88,"anchorX":0.47265625,"anchorY":0.5}}]],[2,[{"id":"face-rage-bull","label":"Rage Bull","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M89%2076Q25%2078%2028%2025Q57%2051%2084%2046L111%2073Z%22%20fill%3D%22%23f2deaa%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M89%20180Q25%20178%2028%20231Q57%20205%2084%20210L111%20183Z%22%20fill%3D%22%23f2deaa%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%23d96b4e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%23d96b4e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23d96b4e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M139%2096Q185%20105%20177%20130Q180%20152%20139%20164Z%22%20fill%3D%22%23642d34%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M139%2099L151%20108%20139%20119M139%20143L151%20151%20139%20160%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M54%20100Q46%20128%2054%20156L72%20164V92Z%22%20fill%3D%22%23a43f36%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M77%2081L64%2099M77%20175L64%20157%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.84,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-knockout","label":"Knockout","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%2263%22%20r%3D%2218%22%20fill%3D%22%23ce4c42%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%22193%22%20r%3D%2218%22%20fill%3D%22%23ce4c42%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2280%22%20fill%3D%22%23a83a3b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%2F%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2263%22%20fill%3D%22%23f1b85b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M139%2096Q185%20105%20177%20130Q180%20152%20139%20164Z%22%20fill%3D%22%23642d34%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M139%2099L151%20108%20139%20119M139%20143L151%20151%20139%20160%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M65%2070Q39%2095%2040%20128Q39%20161%2065%20186L83%20166Q62%20128%2083%2090Z%22%20fill%3D%22%23e86450%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M54%20112V144%22%20fill%3D%22none%22%20stroke%3D%22%23f8b08a%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.88,"anchorX":0.47265625,"anchorY":0.5}}]],[3,[{"id":"face-herbal-heart","label":"Herbal Heart","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M83%2064Q29%2062%2038%2019Q76%2018%20105%2060Z%22%20fill%3D%22%2355a16a%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M83%20192Q29%20194%2038%20237Q76%20238%20105%20196Z%22%20fill%3D%22%2355a16a%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%2398c96b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%2398c96b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%2398c96b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cg%20transform%3D%22translate(61%20128)%22%3E%3Cpath%20d%3D%22M0%209%20C-28%20-8%20-9%20-27%200%20-12%20C9%20-27%2028%20-8%200%209Z%22%20fill%3D%22%23f79d99%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M56%2077L68%2088M56%20179L68%20168%22%20fill%3D%22none%22%20stroke%3D%22%234e8554%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-jungle-medic","label":"Jungle Medic","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%2263%22%20r%3D%2217%22%20fill%3D%22%238cbf73%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%22193%22%20r%3D%2217%22%20fill%3D%22%238cbf73%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2280%22%20fill%3D%22%23477e52%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%2F%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2263%22%20fill%3D%22%23cfe4a4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cg%20transform%3D%22translate(58%20128)%22%3E%3Cpath%20d%3D%22M-8%20-20H8V-8H20V8H8V20H-8V8H-20V-8H-8Z%22%20fill%3D%22%23fff9df%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M77%2061Q47%2042%2059%2023Q87%2030%2093%2057Z%22%20fill%3D%22%237bb85a%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.88,"anchorX":0.47265625,"anchorY":0.5}}]],[4,[{"id":"face-amethyst","label":"Amethyst Guard","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M71%2079L25%2066%2045%2030%2095%2055Z%22%20fill%3D%22%239e8ae0%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M71%20177L25%20190%2045%20226%2095%20201Z%22%20fill%3D%22%239e8ae0%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%2269%22%20r%3D%2217%22%20fill%3D%22%23c0aff5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%22187%22%20r%3D%2217%22%20fill%3D%22%23c0aff5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2046L174%2065%20202%20103%20202%20153%20174%20191%20121%20210%2066%20191%2041%20151%2041%20105%2066%2065Z%22%20fill%3D%22%23c0aff5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M66%2065L70%2096%2041%20105%20M66%20191L70%20160%2041%20151%22%20fill%3D%22none%22%20stroke%3D%22%237866bd%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20128L70%20110%2083%20128%2070%20146Z%22%20fill%3D%22%23eee7ff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-ice-guardian","label":"Ice Guardian","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%2275%22%20r%3D%2217%22%20fill%3D%22%238ac9dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%22181%22%20r%3D%2217%22%20fill%3D%22%238ac9dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2048Q158%2055%20194%2083L194%20140Q177%20189%20121%20211Q65%20189%2048%20140V83Q84%2055%20121%2048Z%22%20fill%3D%22%23a7dce9%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M90%2097Q106%20105%2090%20113%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M90%20147Q106%20155%2090%20163%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M141%20112Q155%20130%20141%20146%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%2086L78%2078%2083%2099%2068%20112Z%22%20fill%3D%22%23e7fcff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170L78%20178%2083%20157%2068%20144Z%22%20fill%3D%22%23e7fcff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M52%20119V137%22%20fill%3D%22none%22%20stroke%3D%22%234b9cb8%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}}]],[5,[{"id":"face-prickly","label":"Prickly Pal","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M79%2072L41%2040%2043%2093%2013%20111%2042%20128%2013%20145%2043%20163%2041%20216%2079%20184Z%22%20fill%3D%22%23e8d7a4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%2385bb64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%2385bb64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%2385bb64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M139%2096Q185%20105%20177%20130Q180%20152%20139%20164Z%22%20fill%3D%22%23642d34%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M139%2099L151%20108%20139%20119M139%20143L151%20151%20139%20160%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M55%2092L68%20101M55%20164L68%20155M49%20128H63%22%20fill%3D%22none%22%20stroke%3D%22%23477c45%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.85,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-spike-shell","label":"Spike Shell","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M121%2052L100%2015%2083%2057%2043%2038%2048%2078%2014%2095%2042%20128%2014%20161%2048%20178%2043%20218%2083%20199%20100%20241%20121%20204Z%22%20fill%3D%22%23d9dce2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%2263%22%20r%3D%2217%22%20fill%3D%22%23a5aab3%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%22193%22%20r%3D%2217%22%20fill%3D%22%23a5aab3%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2280%22%20fill%3D%22%236e7c8e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%2F%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2263%22%20fill%3D%22%23cbd1d9%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Ccircle%20cx%3D%2263%22%20cy%3D%22128%22%20r%3D%229%22%20fill%3D%22%238793a1%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.83,"anchorX":0.47265625,"anchorY":0.5}},{"id":"spike-rhino-beetle","label":"Happy Face","authorSource":"players","src":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAMAAABrrFhUAAAAYFBMVEUAAAAtLy33z0eCMjL8/PzolZX3zjxeMyxgVCatmE3MsFUsLy4sLy5iYV6JdDVeXl6fjTiXZ1Olo6IAXl4FZgXGqDzHdXUwL0E8QCp2AHZcCQkA/wB4OkJ+gYAAAP8/QUACqJMXAAAAIHRSTlMA/v///////////2Cf//8C////AgP/////AgMB//8B/0xKKV4AAA1ZSURBVHja7V3pYts4DpbUmpeoyznbmd19/7dc27Ik3gRlWVBk4UcnmSZN8BEAQZxZdtBBBx100EEHHXTQQQcddNBBBx100EHbp+bv67F8+7OUMu9JyrJ8Me7LgfeJ5Otg4OD+Ti+BQZmHSO5d+sPs7x8CmQOoHMzki0n//oVA5mDapQwk8L/L+yBPo/LF+d8dAk75Z4x1XVdf/rN7BGz+ac1FMRLv2K4tocU/a3vGyZX6D1vmQGAX9K7f/195/s2vvPcAFAMSRSHYXv0B8/gLm3pJ4NQ0A80OFaAt/GQKwT4eQDpPfJJ7F7H9KYE0+A8BQEwE9vYComH+bRmQ2duuBKAezH/IDtB9iYBu/2PHf/OKdmQFGl0DRAEiticRMBUAQmJPTwKVlwJKTNOBZi8msAYDIH6eDjTNu9MEyHQLYIrAln08z+uncWoAg/OvXQTlhpn/5+7r3MnxFbM0QAdAbk7YBxdvym5qF7ea6Sx1J3iWDmzRE3CzbsBgApBgAshGAWhgzCsJX+VLKRyAi7tYb88K+tLaUEqwgRcA2i1eAw9w/8MBeLOetc8FoNieBDx2+MNLsChAr8HtAbAA+30sJB4M2CIAZb4QMf4TfeHF2L9BIH6cIyTzZakWPwqAyPEzxuqWcy7u1LZtzRiNm4KoKRSbeAwFbB+lrL7w7XnJtG0IhYsekBgC9QYAaMqANRt5v3Jy54b0H/efCF57QbjFxjduA9+82v/NhrS27xTH/y+4D4OwMST6a/h9S9rfc0/ImM50pjkVXW6Z+x/i0Lcgkg10Hj+tRZFOwg1B51QDYgkAToZYLsZ+b9KoTw3cQoSeF/DILJnHPrlZgwRDwJHTAi71rwq4Ix+/2MKGgCOnh8tHPNhEW8BNTC8qoedG10+LlJ5n3ALEqRsBoqqLQK4PsPmvH5R91cB31r/eBnPj618BpesJS4rFyDaGPCgk6OfPBq9nEfaJVQGjIEAK+y9LbP7H419ICG6lcA47QG4/wLIR6/LfOPl/All8tj6nGfn8F7n8XMZQN/RfF6C589m0dtrjgTD2Ms8DZAMgbfP3PAgYhP83TP6rBU1fvBzSyX+DaQDq4tnEYl1TqAaAFQUqAusHQdbU/7gWrN85Ka37j+DJAEIMTDcAdLn7nwTj32IzvVL6byCC/OgcTZ8ST1gUXA6Ixn5jF/RHDlSItr5Q28fHiTNILoTg7YU+guLUbmOGAvgCvHU21YrgUtZ+DLHcEQDBtfQYZR0XsEDZFvKfLPU9PyS9h4yQOyvGPCFlgd4dYfS0BTuafD48G7vghD8nSHugiJJLs81AidEfAvcAa+/FLRwprUAmQLUXyEpgBAEY+BHrChzEAHC/sBlyGgjqAYhQ2l8AAchpG7kLcX2gGhbG+a7O5/Pv87mqAgDQkRzVAX7NWj0XrB0P8Px/T1Q5Abhz/q8TA6M64PIhRQwDlcE8jUdRz1EAfulkYFAbCGDmAoEugG6qq1QALhD8qyOgeMsELxv8BhUA07Y5ACBhAAwh0N7bhghcfRMUJzAQBDAvwHMyAKYpGDsoiaNLDEMDvkKPIOvRFgXAIQKGFNR+EUPRgK+QBbA8oN/zALhBoJTIeH5EiWMCORyA6hEAqPPV0SKIwB/NBAbSQNwvAHMAoIr3NF4Gmp+xmgbIOXeg5gakAnChrKNG5hlPB4B93czPP/wanAA4najDIUJpFATGQXoA/vf74vtXlcb+DAA+T6dT50J9/eLYvyXsGSQsy/cAAN3ppCDAcMujgX3NCwJAe/5Pp0q/CQiODgA14GNBCbjzfzpPAYixAGdlHdAfgnUcgP+kAED9BuCkKUE1mcHVdUCCvCAyAJA9DMCoAIoSfAvni2htAAJeEJmlAnEATmoVIjF9Ibm6CSDRYNDDANBa5X8QASpGd0gzAs2qAHSrAKAJwCgC02ipbk0r2BijDQDjzbJHbwGd/0EEpjDEykZAH21A4vmQ6kEADAE4cdMFWblVTgJNwHQyjwFgasAoAhypWTIHAzCY52phADrTCVMB+LMhAEYX5fyQCnyaAJzNbMS6vqCWESawQo6HboGTRczQgXajAExtfNWyAHSYAGi3IIkAMDlp5ycAwFDGR5VqTjha1MRdAdELnR8C4J5wZa4E5MYAUL20MSjkzw4DAThtBAAGqYrUA4PVxLvmzISuQS8A44uwoCu2y8nUwuA6jxZIhAH4tAGoDF+QrVgqkgxACAFWxLLDyQBsTwKcJXL6cJhET3BLAABLWzsanI2zfwCs1i7GWtfkB3dEyAvABzoAwOLmvlCYX1di3KgVepV0BIDPTQFQzmyPIJDZHxSoA6YKUCwASAIAZPxqkgjALw8AFB+ApVqDU6LCkyPklIByRQByQZYGIJIY0gGgKDGxhNfgYgCYInCm23gNRoLCCwJgeIOh5/CmIkKLqYAhAp1RLoUWEarXAsBAoDMEsMYCgK1zC/gSpGNWYt2gqJzpCDwGgIYAVWsEVs8L6DOfVwNAQcC0gWLdGhF4amxZAC4e4acGQI1yCz7lHgSVyd3ShELxA7kbgOYHWkEwAPRX9zkIAFZiKHtfflwAGICLS/RrCK4wNADk0kaAwAFQysY5kg18e4IRmAMA8xRJrdE+OFcHyGO3wB0BtUAPo04wm7kCqW+N5y3nbas2hZM0AEYNmKJqa3cMNMBCQSsmaLTPC1UskgFgY6UoX3+KYjlDBxwDv3oMDABoigCgNQwkzw3xpEZYS4zUGBSAyt2YtRL/mg60Eckn/syQco3CAKCWABCchgmgDtz5rxOSozEAzB9KkNrG8gRXgOVLATDyT7EbB42uKRKCgGnVAecbmQUSQQCGRvLJBVAxR2kdfTfXYXqnpevyXwHa532PIOX8Na3DGiTimp8a8PDC7fMkHhVWXEDFABB93O56GqBXTFO/k2uOz5gJgOoCKy6AMUx63QECsAEagO5xGABKAzlXLpkab4qINGw5AfXOVjMBUPivC48ArD1LDjJGkMEACDyHqZ//gmAKgCECHDjzrUqeIaK3zuvaJlCnyQPmKNnDgc7p1yD18o+7T6IBiEBAA/xjdPyTE3T+9bVqKBtVosMUmV8AgABo7BvrCvQrFmOgYHSa3r1rrArOD7AGKXnYt3oUGbIAmBN1W3/zdF8aXrnnB+jXYA8AtWcoWQibC0WaDNkK2GaAK4p/9vYLGADYAzPuoZPgDYO1VSw8U5mDWmdtAFyD1DzqhTtS05gn5RPSNAAos7h3LZw07ass/6JgoCtBN2d+gGEEfTXFJFqAXuIrgWEIZwDgYL8TdpzN/dWy/Gd9O2iMluYuOX0AgNuOOhL3MBG9IRlAgHnbJmEA9ENnrWALp/mWEMj9CLSQ5mkfAMOCQvj5Y1kCBwLGmKv/gG+BsZuAawlVdYaiCK9mRRCC0o50E6N665wCAKu5v958kv8vPwINqhlQZ5/y3IuAGwDGebDePqT/eHO2/0qvHWBeBNwAxDaUmPyzjSwakM550dpMce8sMV0CCshICs33dG1aKpENodIPKNTO2WzqHP7OAwD49iww+6f0zUgWBBk6AtRI+06ds3rv7FDnAVABa0T5VKcqLNc4+7Mq+28OBPh0bX/lwfQ4AQHQ0tC8dTMDX2bv2DKQsw/Pb+66M9tpcDIwx6xVZthJeOz40CQEofH6bOy4ENdd9Jx/eNKMtpbrATJ7ISO+Uzz8lsRbInKL8hBALZ2F4JezTt1cuvq2AQT6pdPEcVn1u0OC7QbD8pHajawNHMN1CDPX4m06LkYQvGPsFu1iF2cXtpKJeOqrGOSeyLayejx3Snq814R4y8tq33dzbCvg2j78Ze7TSSgsrZ22g/vLbtGXr2fu/evOuKZDJjSuuHP1fHihKWLBxHQdSg8E941J/n1i6l94Dj9amVpjm0G3Goz33rAyicRE3+M80dg6a4xR41BbOEQ7RLCS/rpvzP/dImpJGLYORITgdjMyxh0wCH4dMRH4RogdWX/EbLoQjLGMK3VX6j+MfQNsnevqI2a9tjAOQRIx6DZvtgkAonrwHPYJSgPN8yFgbUJTUr0lAJaBANyYpUYWtgLAErYgrT11ewA8LAZp7al8gwBcIJAvDsBDGKQBUG8VgAQQrluEy9TGNKRO6qTQ+R0EGeS9tO3GXABktk3675W/Cw4KEJdPyrIsVUcS1pln0/fmAfijcOn0oa3ACptpA8tss/TWhHg3AaAJ7embtoFJryk5Swc2EhBZAoBylg6gNNKuEF3lcy7Bnw6AnCECHDFF/lQdgIrAngQAvtzckxcpsaLizxEBBkgttRsooX9ekqmOAtDmexKAiwg00kIAbAB3IQBmnjFcQ8e30D3w5FASgy94ldk+SOZ5pDWtT7ZaZQTZXggUIbersH6+BfQicO8jCNfQyGw/5IgoU9ZxIW6jydrWlVPcE//vnpj6NcXszadme6LmPTmanO3HAHi1IMz/7igFAbm7809DoMx2ShLK//teEShfVvzBEMhs91S+Nvs3COSL2T4nBtLOJb8MjTauvGZXlXTqK2HQZAcddNBBBx100EEHHXTQQQcddNBBBx30MP0fDWcMg7YAahIAAAAASUVORK5CYII="}]],[6,[{"id":"face-heart-guard","label":"Heart Guard","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2259%22%20r%3D%2217%22%20fill%3D%22%23ed919b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22182%22%20r%3D%2217%22%20fill%3D%22%23ed919b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2052C175%2023%20211%2081%20193%20128Q174%20181%20121%20209Q68%20181%2049%20128C31%2081%2067%2023%20121%2052Z%22%20fill%3D%22%23f1a6ad%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cg%20transform%3D%22translate(61%20128)%22%3E%3Cpath%20d%3D%22M0%209%20C-28%20-8%20-9%20-27%200%20-12%20C9%20-27%2028%20-8%200%209Z%22%20fill%3D%22%23dd5267%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-golden-shield","label":"Golden Shield","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%2275%22%20r%3D%2217%22%20fill%3D%22%23e8c15e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%22181%22%20r%3D%2217%22%20fill%3D%22%23e8c15e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2048Q158%2055%20194%2083L194%20140Q177%20189%20121%20211Q65%20189%2048%20140V83Q84%2055%20121%2048Z%22%20fill%3D%22%23f3d477%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M63%2093L78%2083%2078%20173%2063%20163Z%22%20fill%3D%22%23dcae4e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20transform%3D%22translate(62%20128)%22%3E%3Cpath%20d%3D%22M-8%20-20H8V-8H20V8H8V20H-8V8H-20V-8H-8Z%22%20fill%3D%22%23fff8dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.88,"anchorX":0.47265625,"anchorY":0.5}}]],[7,[{"id":"face-thunder-dash","label":"Thunder Dash","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M83%2082L42%2034%2042%2089%2013%2080%2052%20141%2052%20102Z%22%20fill%3D%22%23fbd25a%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M83%20174L42%20222%2042%20167%2013%20176%2052%20115%2052%20154Z%22%20fill%3D%22%23fbd25a%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%2371b4dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%2371b4dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%237ec9e9%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M63%2099L48%20132H66L55%20161%2082%20123H65Z%22%20fill%3D%22%23fff09c%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.83,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-rocket-rush","label":"Rocket Rush","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M76%2096L35%2075%2013%2094%2043%20119%2076%20129Z%22%20fill%3D%22%23d75c49%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M76%20160L35%20181%2013%20162%2043%20137%2076%20127Z%22%20fill%3D%22%23d75c49%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M46%20109L12%20128%2046%20147Z%22%20fill%3D%22%23ffcb62%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22164%22%20cy%3D%2276%22%20r%3D%2217%22%20fill%3D%22%23d75c49%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22164%22%20cy%3D%22180%22%20r%3D%2217%22%20fill%3D%22%23d75c49%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2055Q174%2064%20200%20128Q174%20192%20121%20201Q51%20194%2045%20128Q51%2062%20121%2055Z%22%20fill%3D%22%23f0eee3%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M54%20107L72%20101V155L54%20149Z%22%20fill%3D%22%23e77a61%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.85,"anchorX":0.47265625,"anchorY":0.5}}]],[8,[{"id":"face-crimson-apple","label":"Crimson Apple","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M52%20128Q27%20111%2025%2092%22%20fill%3D%22none%22%20stroke%3D%22%23785239%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M44%20120Q15%20128%2018%20153Q43%20160%2064%20135Z%22%20fill%3D%22%2378b968%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2266%22%20r%3D%2217%22%20fill%3D%22%23e96b64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22182%22%20r%3D%2217%22%20fill%3D%22%23e96b64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M55%20128C27%2096%2050%2055%2092%2055Q111%2055%20121%2063Q154%2042%20179%2073Q216%20105%20192%20149Q180%20201%20131%20203Q112%20207%2097%20195Q52%20206%2043%20161Q39%20144%2055%20128Z%22%20fill%3D%22%23e96b64%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M72%2085Q84%2074%2097%2077%22%20fill%3D%22none%22%20stroke%3D%22%23fbb3a1%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-golden-apple","label":"Golden Apple","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M57%20118Q12%2093%2017%2063Q51%2062%2077%20103Z%22%20fill%3D%22%2378a955%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M72%20129L30%20126%22%20fill%3D%22none%22%20stroke%3D%22%2379532f%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2269%22%20r%3D%2217%22%20fill%3D%22%23f4ce69%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22188%22%20r%3D%2217%22%20fill%3D%22%23f4ce69%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M58%20127C31%2084%2065%2052%20104%2060Q121%2069%20137%2060Q186%2045%20202%20111Q213%20166%20170%20193Q145%20210%20119%20198Q87%20209%2061%20184Q34%20157%2058%20127Z%22%20fill%3D%22%23f4ce69%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Ccircle%20cx%3D%2267%22%20cy%3D%22143%22%20r%3D%226%22%20fill%3D%22%23e79b56%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%2274%22%20cy%3D%22157%22%20r%3D%225%22%20fill%3D%22%23e79b56%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}}]],[9,[{"id":"face-bubble-diver","label":"Bubble Diver","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M66%2081H32Q20%2081%2020%2094V162Q20%20175%2032%20175H66Z%22%20fill%3D%22%23e6af58%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%2263%22%20r%3D%2217%22%20fill%3D%22%2375c2cf%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22173%22%20cy%3D%22193%22%20r%3D%2217%22%20fill%3D%22%2375c2cf%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2280%22%20fill%3D%22%234f8eab%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%2F%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2263%22%20fill%3D%22%2377c9d6%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22155%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22152%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%22148%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Cpath%20d%3D%22M83%2078Q63%2091%2063%20128Q63%20165%2083%20178L105%20164Q91%20128%20105%2092Z%22%20fill%3D%22%23e2f5ef%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M52%20113V143%22%20fill%3D%22none%22%20stroke%3D%22%23f7df9e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-octo-swim","label":"Octo Swim","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M74%2081Q20%2047%2025%2082Q25%20105%2057%20109Q8%20121%2020%20144Q26%20164%2062%20150Q22%20180%2038%20204Q53%20221%2083%20180Z%22%20fill%3D%22%23b693d2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%23b693d2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%23b693d2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23b693d2%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cellipse%20cx%3D%22102%22%20cy%3D%22105%22%20rx%3D%2215%22%20ry%3D%2219%22%20fill%3D%22%23fffdf4%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22107%22%20cy%3D%22102%22%20r%3D%228%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%22110%22%20cy%3D%2298%22%20r%3D%223%22%20fill%3D%22%23fff%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M93%20145L104%20155%2093%20165%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M137%2091C190%2095%20190%20161%20137%20165Z%22%20fill%3D%22%23943f3d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M166%20151Q150%20139%20167%20119Q180%20135%20166%20151Z%22%20fill%3D%22%23eea0a1%22%2F%3E%3Ccircle%20cx%3D%2261%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%23f4c3dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Ccircle%20cx%3D%2261%22%20cy%3D%22150%22%20r%3D%227%22%20fill%3D%22%23f4c3dd%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M71%2085Q82%2076%2091%2076%22%20fill%3D%22none%22%20stroke%3D%22%23e4c9ef%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}}]],[10,[{"id":"face-quiet-ghost","label":"Quiet Ghost","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M70%2070Q36%2061%2023%2091L40%20114%2019%20135%2043%20155%2026%20186Q59%20204%2091%20181Z%22%20fill%3D%22%23d9d0ed%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%2272%22%20r%3D%2217%22%20fill%3D%22%23a49ac5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22174%22%20cy%3D%22184%22%20r%3D%2217%22%20fill%3D%22%23a49ac5%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M121%2046Q184%2042%20205%20128Q184%20214%20121%20210Q43%20207%2040%20128Q43%2049%20121%2046Z%22%20fill%3D%22%235f527e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22130%22%20cy%3D%22128%22%20r%3D%2259%22%20fill%3D%22%23bfb5df%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Cpath%20d%3D%22M90%2097Q106%20105%2090%20113%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M90%20147Q106%20155%2090%20163%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M141%20112Q155%20130%20141%20146%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-shadow-ninja","label":"Shadow Ninja","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M64%2091L21%2053%2024%2099%2050%20129%2020%20160%2024%20203%2064%20165Z%22%20fill%3D%22%234d5366%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%237e8795%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%237e8795%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%234d5366%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cpath%20d%3D%22M83%2078Q119%2061%20140%2076L132%2092Q115%2089%2083%2094Z%22%20fill%3D%22%23d66b66%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M132%2091Q203%20112%20180%20167Q149%20183%20122%20163L122%2095Z%22%20fill%3D%22%23363b49%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.87,"anchorX":0.47265625,"anchorY":0.5}}]],[11,[{"id":"face-wrecking-crew","label":"Wrecking Crew","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M61%2081L28%2063%2018%2086%2041%20128%2018%20170%2028%20193%2061%20175Z%22%20fill%3D%22%236b737b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%2267%22%20r%3D%2217%22%20fill%3D%22%23d8a34b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22169%22%20cy%3D%22189%22%20r%3D%2217%22%20fill%3D%22%23d8a34b%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Ccircle%20cx%3D%22121%22%20cy%3D%22128%22%20r%3D%2275%22%20fill%3D%22%23edb95d%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2211%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M139%2096Q185%20105%20177%20130Q180%20152%20139%20164Z%22%20fill%3D%22%23642d34%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M139%2099L151%20108%20139%20119M139%20143L151%20151%20139%20160%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M78%2052Q34%2069%2031%20128Q34%20187%2078%20204L94%20173Q59%20128%2094%2083Z%22%20fill%3D%22%23f4cf58%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M51%20100V156%22%20fill%3D%22none%22%20stroke%3D%22%23b18439%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.85,"anchorX":0.47265625,"anchorY":0.5}},{"id":"face-wall-breaker","label":"Wall Breaker","authorSource":"ai","nxHands":2,"src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Cg%20data-nx-hands%3D%222%22%3E%3Ccircle%20cx%3D%22177%22%20cy%3D%2271%22%20r%3D%2217%22%20fill%3D%22%23b38b72%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3Ccircle%20cx%3D%22177%22%20cy%3D%22190%22%20r%3D%2217%22%20fill%3D%22%23b38b72%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M72%2052L158%2050%20194%2083%20203%20143%20164%20196%2075%20204%2039%20168%2039%2088Z%22%20fill%3D%22%23bf9d83%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M87%2092L119%20101V118Q84%20121%2087%2092Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22106%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M87%20142L119%20151V168Q84%20171%2087%20142Z%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%22106%22%20cy%3D%22156%22%20r%3D%227%22%20fill%3D%22%2330312e%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M139%2096Q185%20105%20177%20130Q180%20152%20139%20164Z%22%20fill%3D%22%23642d34%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M139%2099L151%20108%20139%20119M139%20143L151%20151%20139%20160%22%20fill%3D%22%23fff9e8%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M73%2055L65%2086%2080%20111%2054%20137%2070%20165%2062%20193%22%20fill%3D%22none%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M44%2095L62%20107%2056%20122Z%22%20fill%3D%22%23e1bda0%22%20stroke%3D%22%2330312e%22%20stroke-width%3D%224%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E","worldFit":{"scale":0.86,"anchorX":0.47265625,"anchorY":0.5}}]],[14,[]]]);
    // NEXUS Shop. Only public Sploop item numbers cross the relay. The
    // browser loads the game's own layers, never a URL supplied by a peer.
    // Hat family, file and horizontal offset are different things.
    const nxShopHats=new Map([
        [1,['items/berry_farm',0]], [2,['entity/hat_1',10]], [3,['entity/hat_2',13]],
        [4,['entity/hat_3',10]], [5,['entity/hat_4',10]], [6,['entity/hat_5',15]],
        [7,['entity/hat_6',23]], [8,['entity/hat_7',5]], [9,['entity/hat_8',5]],
        [10,['entity/hat_9',5]], [11,['entity/hat_11',10]], [13,['entity/hat_10',2]],
        [14,['entity/hat_14',0]]
    ]);
    const nxShopNames=[
        new Map([...NX_HAT_FAMILIES.map(([id,name])=>[id,name]),[13,"Pumpking's Curse"]]),
        new Map([
            'Mustache','Sun Glasses','Yellow Cap','Blue Cap','Purple Cap','Green Cap','Pink Bow',
            '3D Glasses','Scar','Turban','Bandage','Crazy Glasses',"Cow's Snout",'Carrot','Horn',
            'Tusk','Mammoth Hair','Mammoth Ears','Leaf','Black Mustache','Snowman Hat','Blue Beanie',
            'Green Beanie','Purple Beanie','Orange Beanie','Yellow Scarf','Red Scarf','Green Scarf',
            'Red Nose','Mask','Garlands','Dog Fur','Nails','Horns','Alien Eyes 1','Exorbited',
            'Goblin Ears','Brain','Axe','Hannibal','Face Mask','Green Beanie','Grey Beanie',
            'Snow Beanie','Girly Beanie','Pottah Scarf','Cyborg','Acorn Hat','Rabbit Ears',
            'Alien Eyes 2','Wolf Ears',"Duck's Beak",'Monkey Ears','Tamer Cap','Yellow Cap','Grey Cap',
            'Blue Cap','Daisy Petals','Knight Mask','Blue Hair','Angel Halo','Black Hair','White Hair',
            'Mysterious Mask','Jason Mask'
        ].map((name,i)=>[i+1,name])),
        new Map([
            'Mammoth Tail','Dragon Wings','Swords','Blue Cape','Christmas Cape','Speedy Cape',
            'Garland','Baby Elf','Gift','Yellow Bag','Cauldron','Pumpkin','Trident','Vampire Cape',
            'Broom Stick','Scythe','Bat Wings','Candies','Skeleton','Ghost Cape','Plant','Rose',
            "Cupid's Wings",'Treasure Map','Phone','Cotton Candy','Candy Apple','Bear Backpack',
            'Deer Backpack','Popcorn','Soda','Backpack','Magick Wand',"Valentine's Day",
            'Tentacles Backpack','Devil Wings','Angel Wings','Crank','Fir Tree','Jester Card',
            'Boom!','US Flag','EU Flag','AS Flag','International Flag','Knife'
        ].map((name,i)=>[i+1,name]))
    ];
    function nxShopValid(look){
        return Array.isArray(look)&&look.length===3&&nxShopNames.every((names,i)=>look[i]===0||names.has(look[i]));
    }
    const nxShopLook=nxShopValid(cfg.shopItems)?cfg.shopItems.slice():[0,0,0];
    // One composite cosmetic ID in the existing gear namespace. Decimal
    // pairs encode hat, accessory, back and optional underlying hat family.
    // Even a full Community ID fits (47 of 48 chars). Old clients ignore
    // unknown IDs. When off, transmit the exact original gear value.
    function nxShopGear(gear,look){
        if(!nxShopValid(look)||!look.some(Boolean))return gear;
        const code=[...look,gear?.[0]||0].map(n=>String(n).padStart(2,'0')).join('');
        const id='nx1-'+code+(gear?'-'+gear[1]:'');
        return id.length<=48?[1,id]:gear;
    }
    function nxShopDecode(value){
        const plain={gear:validatedPeerGear(value),shop:null};
        if(!Array.isArray(value)||value.length!==2||value[0]!==1||typeof value[1]!=='string'||value[1].length>48)return plain;
        const match=/^nx1-(\d{2})(\d{2})(\d{2})(\d{2})(?:-([a-z0-9-]+))?$/.exec(value[1]);
        if(!match)return plain;
        const shop=match.slice(1,4).map(Number),family=Number(match[4]);
        const gear=family?validatedPeerGear([family,match[5]]):null;
        if(!nxShopValid(shop)||!shop.some(Boolean)||(family?!gear:!!match[5]))return plain;
        return {gear,shop};
    }
    function nxShopFor(wearer,now){
        if(!wearer||!validGamePlayerId(wearer.id)||!alive||!ownPosition||now-lastPlayerTick>1000)return null;
        // Don't expose hidden wearers or replace an in-progress Community preview.
        if(wearer.hat===1||wearer.hat===10)return null;
        if(wearer.id===myId)return nxCommunityDraft?.hat===nxVisualHat(wearer.hat)||!nxShopLook.some(Boolean)?null:nxShopLook;
        if(!nxRankSharing())return null;
        let found=null;
        for(const peer of nexusPeers.values()){
            if(peer.gameId!==wearer.id||now<peer.at||now-peer.at>3500)continue;
            if(found)return null;
            found=peer;
        }
        if(!found?.shop||nxBlockedUsers.has(found.accountId)||Math.hypot(wearer.x-found.x,wearer.y-found.y)>350)return null;
        return found.shop;
    }
    const nxShopImages=new Map();
    function nxShopPath(slot,id){
        if(!nxShopNames[slot]?.has(id))return null;
        return slot===0?nxShopHats.get(id)[0]:'skins/'+(slot===1?'accessory':'back')+id;
    }
    function nxShopImage(path){
        if(!path)return null;
        if(!nxShopImages.has(path)){
            const image=new Image();
            // Retry a transient failure on next use, without a request per frame.
            image.onerror=()=>setTimeout(()=>{
                if(nxShopImages.get(path)===image)nxShopImages.delete(path);
            },30000);
            image.src=location.origin+'/img/'+path+'.png';
            nxShopImages.set(path,image);
        }
        return nxShopImages.get(path);
    }
    function nxShopReady(look,slot){
        if(!look?.[slot])return null;
        const img=nxShopImage(nxShopPath(slot,look[slot]));
        return nxAiReady(img)?img:null;
    }
    function nxShopPaint(draw,ctx,image,x,y,unit=.5){
        if(!image)return;
        const w=image.naturalWidth*unit,h=image.naturalHeight*unit;
        draw.call(ctx,image,x-w/2,y-h/2,w,h);
    }
    // Back layers occur before arms. Body and accessory draws share an
    // origin and rotation. Track only confirmed players in this canvas frame.
    const nxShopBacks=new Set(),nxShopFronts=new Map();
    const nxShopOffsets=new Map([...nxShopHats.values()]);
    function nxShopClear(){nxShopBacks.clear();nxShopFronts.clear();}
    function nxShopDraw(ctx,img,args,body,draw){
        if(!alive||!ownPosition||!validGamePlayerId(myId)||document.hidden||
            (!nxShopLook[0]&&!nxShopLook[1]&&!nxShopLook[2]&&!nexusPeers.size))return false;
        if(body){
            const {wearer,b}=body,look=nxShopFor(wearer,performance.now());
            if(!look)return false;
            const back=nxShopReady(look,2),accessory=nxShopReady(look,1),hat=nxShopReady(look,0);
            if(!back&&!accessory&&!hat)return false;
            const {cx,cy,w}=b.frame,unit=w/(img.naturalWidth||img.width);
            if(!nxShopBacks.has(wearer.id))nxShopPaint(draw,ctx,back,cx,cy,unit);
            const ai=!hat&&nxAiBodyDraw(ctx,img,args,body);
            if(!ai?.skip)draw.call(ctx,ai?.image||img,...(ai?.args||args));
            nxShopPaint(draw,ctx,accessory,cx,cy,unit);
            if(hat&&!wearer.hat)nxShopPaint(draw,ctx,hat,cx-nxShopHats.get(look[0])[1],cy,unit);
            if(accessory||hat)nxShopFronts.set(wearer.id,{accessory,hat,hatId:look[0],x:b.x,y:b.y,unit});
            return true;
        }
        const src=img.currentSrc||img.src||nxHatSource(img);
        const match=typeof src==='string'&&/\/img\/(?:skins\/(back|accessory)\d+|entity\/hat_(\d+))\.(?:png|webp)(?:[?#].*)?$/i.exec(src);
        if(!match)return false;
        const part=match[1]?.toLowerCase(),hatFile=match[2];
        if(part!=='back'&&!nxShopFronts.size)return false;
        const now=performance.now();
        const b=nxCommunityDrawFrame(img,args,ctx.getTransform());
        if(!b)return false;
        const {cx,cy,w}=b.frame,unit=w/(img.naturalWidth||img.width);
        // Use the center of the avatar even for wide wings and offset hats.
        const offset=hatFile?nxShopOffsets.get('entity/hat_'+hatFile):0;
        if(offset===undefined)return false;
        const anchor={...b,x:b.x+offset*b.m.a,y:b.y+offset*b.m.b,frame:{w:70,h:70}};
        const wearer=nxAiLayerWearer(anchor,ctx.canvas.width,ctx.canvas.height,ownPosition,playerDirections,myId,now,winterPositionHistory,'body');
        if(!wearer)return false;
        if(part==='back'){
            const back=nxShopReady(nxShopFor(wearer,now),2);
            if(!back)return false;
            nxShopPaint(draw,ctx,back,cx,cy,unit);nxShopBacks.add(wearer.id);return true;
        }
        const front=nxShopFronts.get(wearer.id);
        if(!front||Math.hypot(front.x-anchor.x,front.y-anchor.y)>4*b.scale)return false;
        if(part==='accessory')return !!front.accessory;
        if(!front.hat||nxShopHats.get(nxVisualHat(wearer.hat))?.[0]!=='entity/hat_'+hatFile)return false;
        nxShopPaint(draw,ctx,front.hat,cx+offset-nxShopHats.get(front.hatId)[1],cy,front.unit);
        return true;
    }

    const nxHatImages=new Map(),nxHatBitmapSources=new WeakMap(),nxNativeHatAssets=new Map();
    // The global community catalog is independent of the local collection.
    // Saved entries are IDs, while remote appearances are fetched on demand.
    const nxCommunityCache=new Map(),nxCommunityJobs=new Map(),nxCommunityRetry=new Map(),nxCommunityQueue=[];
    let nxCommunityActive=0,nxCommunityBasePromise=null;
    const nxCommunityId=id=>typeof id==='string'&&/^u-[a-f0-9]{32}$/.test(id);
    const nxCommunityHat=id=>Number.isInteger(id)&&((id>=1&&id<=11)||id===14);
    // Community identities and private local block preferences are separate
    // from game nicknames, global HUD defaults and the creator session.
    const nxAccountBase='https://nexus-peer-relay.kurofunways.workers.dev';
    const nxAccountStorage='NEXUS.community.account.v1',nxBlockStorage='NEXUS.community.blocks.v1';
    const nxAccountId=id=>typeof id==='string'&&/^a-[a-f0-9]{32}$/.test(id);
    const nxAccountName=name=>typeof name==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{2,23}$/.test(name)?name:null;
    const nxAccountPassword=p=>typeof p==='string'&&p.length>0&&p.length<=4096;
    const nxAccountToken=token=>typeof token==='string'&&/^a-[a-f0-9]{32}\.[a-f0-9]{64}$/.test(token);
    function nxAccountPublic(value){
        return nxAccountId(value?.id)&&nxAccountName(value.name)?{id:value.id,name:value.name,suspended:value.suspended===true,banned:value.banned===true}:null;
    }
    function nxAccountRead(){
        try{
            const v=JSON.parse(localStorage.getItem(nxAccountStorage)||'null'),account=nxAccountPublic(v?.account);
            return account&&!account.banned&&nxAccountToken(v.token)&&v.token.startsWith(account.id+'.')?{account,token:v.token,share:v.share===true}:null;
        }catch{return null;}
    }
    let nxAccountSession=nxAccountRead(),nxAccountRevision=0;
    function nxAccountSet(value,reconnect=true){
        const prior=nxAccountSession;
        nxAccountSession=value;nxAccountRevision++;
        try{if(value)localStorage.setItem(nxAccountStorage,JSON.stringify(value));else localStorage.removeItem(nxAccountStorage);}catch{}
        if(reconnect&&(prior?.token!==value?.token||prior?.share!==value?.share)){
            disconnectPeers();peerTick();
        }
    }
    function nxAccountErrorMessage(error){
        const code=error?.status;
        if(code===404||code===405)return 'Account endpoint unavailable (HTTP '+code+'). Deploy the updated relay/worker.js.';
        if(code===503)return 'Account service unavailable (HTTP 503). Check NEXUS_ACCOUNT_PEPPER and deploy the Worker.';
        if(code===409)return 'Username already exists (HTTP 409). Sign in or choose another name.';
        if(code===429)return 'Too many attempts (HTTP 429). Try again in 15 minutes.';
        if(code===401)return 'Invalid username/password or expired session (HTTP 401).';
        if(code===400)return error?.message==='Choose a different new password'?'Choose a different new password.':'Invalid account details (HTTP 400). Check the name, password and warning checkbox.';
        if(code===403)return error?.message==='Current password is incorrect'?'Current password is incorrect (HTTP 403).':'Account action forbidden (HTTP 403).';
        if(code>=500)return 'Account server error (HTTP '+code+'). Check the Worker logs.';
        if(Number.isInteger(code))return 'Account request failed (HTTP '+code+').';
        if(error?.name==='AbortError'||error?.name==='TimeoutError')return 'Account request timed out. Try again; if the username now exists, sign in.';
        if(error?.name==='TypeError')return 'Cannot reach the account service (network/CORS). Check the Worker deployment and connection.';
        if(error?.name==='SyntaxError')return 'Invalid server response. Check the Worker deployment.';
        return 'Account error: '+(error?.message||'Unknown error');
    }
    async function nxAccountRequest(action,body={},token=''){
        if(!['register','login','session','logout','remove','password'].includes(action))throw Error('Invalid account action');
        try{return await nxCommunityFetch(nxAccountBase+'/skins/account/'+action,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(nxAccountToken(token)?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});}
        catch(e){if(e.status===401&&token&&nxAccountSession?.token===token)nxAccountSet(null);throw e;}
    }
    async function nxAccountAuthenticate(action,name,password,accept,share){
        const revision=nxAccountRevision,result=await nxAccountRequest(action,{name,password,accept});
        const account=nxAccountPublic(result.account);
        if(!account||account.banned||!nxAccountToken(result.token)||!result.token.startsWith(account.id+'.'))throw Error('Invalid account response');
        if(revision!==nxAccountRevision)throw Error('Account changed; retry');
        nxAccountSet({account,token:result.token,share:share===true});return account;
    }
    async function nxAccountChangePassword(currentPassword,newPassword){
        const prior=nxAccountSession;
        if(!prior)throw Error('Sign in first');
        const result=await nxAccountRequest('password',{currentPassword,newPassword},prior.token);
        const account=nxAccountPublic(result.account);
        if(!account||account.banned||account.id!==prior.account.id||!nxAccountToken(result.token)||!result.token.startsWith(account.id+'.')||result.token===prior.token)throw Error('Invalid password change response');
        if(nxAccountSession?.token!==prior.token)throw Error('Account changed; sign in again');
        nxAccountSet({...nxAccountSession,account,token:result.token});
        return account;
    }
    async function nxAccountCheck(){
        const session=nxAccountSession;if(!session)return null;
        const result=await nxAccountRequest('session',{},session.token),account=nxAccountPublic(result.account);
        if(!account||account.id!==session.account.id||account.banned)throw Error('Invalid account response');
        if(nxAccountSession?.token===session.token)nxAccountSet({...nxAccountSession,account},false);
        return account;
    }
    function nxAccountRelayTrusted(socket=peerSocket){
        try{return new URL(socket?.url||'').origin===nxAccountBase.replace('https:','wss:');}catch{return false;}
    }
    function nxBlockRead(){
        const out=new Map();
        try{
            const rows=JSON.parse(localStorage.getItem(nxBlockStorage)||'[]');
            if(Array.isArray(rows))for(const r of rows.slice(0,200)){
                if(!nxAccountId(r?.id)||!nxAccountName(r.name))continue;
                const skins={};
                for(const [hat,id] of Object.entries(r.skins||{}))if(nxCommunityHat(Number(hat))&&typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(id))skins[hat]=id;
                out.set(r.id,{id:r.id,name:r.name,skins});
            }
        }catch{}
        return out;
    }
    const nxBlockedUsers=nxBlockRead();
    function nxBlockSave(){try{localStorage.setItem(nxBlockStorage,JSON.stringify([...nxBlockedUsers.values()]));}catch{}}
    function nxBlockUser(id,name){
        if(!nxAccountId(id)||!nxAccountName(name)||id===nxAccountSession?.account.id)return false;
        if(!nxBlockedUsers.has(id)&&nxBlockedUsers.size>=200)throw Error('Blocked users list is full');
        if(!nxBlockedUsers.has(id)){nxBlockedUsers.set(id,{id,name,skins:{}});nxBlockSave();}
        return true;
    }
    function nxBlockRemove(id){nxBlockedUsers.delete(id);nxBlockSave();}
    function nxBlockChoices(hat){
        const built=hat===14?ALL_WINTER_SKINS:(nxHatCatalog.get(hat)||[]);
        return [{id:'original',label:'Original'},...built.filter(x=>x.id!=='original'),...nxCommunityOwned().filter(x=>x.hat===hat&&!nxBlockedUsers.has(x.ownerId))];
    }
    function nxBlockedSkin(id,hat){
        const block=nxBlockedUsers.get(id);if(!block)return null;
        const selected=block.skins[hat];
        if(!selected||selected==='original')return null;
        if(nxCommunityId(selected)){
            const record=nxCommunityInstalled(selected,hat)&&nxCommunityLookup(selected,hat);
            return record&&!nxBlockedUsers.has(record.ownerId)?record.id:null;
        }
        return (hat===14?ALL_WINTER_SKINS:nxHatCatalog.get(hat))?.some(x=>x.id===selected)?selected:null;
    }
    function nxBlockSetSkin(id,hat,skin){
        const block=nxBlockedUsers.get(id);
        if(!block||!nxCommunityHat(hat)||!nxBlockChoices(hat).some(x=>x.id===skin))return false;
        if(skin==='original')delete block.skins[hat];else block.skins[hat]=skin;
        nxBlockSave();return true;
    }
    function nxCommunityVisiblePeerSkin(id,hat){
        const record=nxCommunityLookup(id,hat);
        return record&&!nxBlockedUsers.has(record.ownerId)?record.id:null;
    }
    function nxCommunityMeta(data){
        if(!data||!nxCommunityId(data.id)||!nxCommunityHat(data.hat)||typeof data.label!=='string'||data.label.length<1||data.label.length>32||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(data.label))return null;
        const owner=nxAccountId(data.ownerId)&&nxAccountName(data.ownerName)?{ownerId:data.ownerId,ownerName:data.ownerName}:{};
        return {id:data.id,hat:data.hat,label:data.label,...owner};
    }
    async function nxCommunityBase(){
        if(publishedRelay){const u=new URL(publishedRelay);u.protocol='https:';return u.href.replace(/\/+$/,'');}
        if(!nxCommunityBasePromise){
            nxCommunityBasePromise=(async()=>{
                const result=await nxCommunityFetch(PEER_DIRECTORY);
                const base=result?.version===1&&validRelay(result.relay);
                if(!base)throw Error('Community store unavailable');
                const u=new URL(base);u.protocol='https:';return u.href.replace(/\/+$/,'');
            })();
        }
        try{return await nxCommunityBasePromise;}catch(e){nxCommunityBasePromise=null;throw e;}
    }
    async function nxCommunityFetch(url,options={}){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
        try{
            const response=await fetch(url,{...options,credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!response.ok){let detail;try{detail=(await response.json()).error;}catch{}const error=Error(typeof detail==='string'?detail:'Community store unavailable');error.status=response.status;throw error;}
            const raw=await response.text();
            if(raw.length>100000)throw Error('Invalid response');
            return JSON.parse(raw);
        }finally{clearTimeout(timer);}
    }
    function nxCommunityOwned(){
        const saved=cfg.communitySkins;
        return Array.isArray(saved)?saved.map(nxCommunityMeta).filter(Boolean).slice(0,40):[];
    }
    function nxCommunityInstalled(id,hat){return nxCommunityOwned().some(x=>x.id===id&&x.hat===hat);}
    function nxCommunitySetOwned(meta,on){
        let saved=nxCommunityOwned().filter(x=>x.id!==meta.id);
        if(on){if(saved.length>=40)throw Error('Collection full (40 community skins)');saved.push(meta);}
        else{
            if(cfg.hatSkins?.[meta.hat]===meta.id)cfg.hatSkins[meta.hat]='original';
            if(meta.hat===14&&cfg.winterHatSkin===meta.id)cfg.winterHatSkin='original';
            if(cfg.hatSkinsForOthers?.[meta.hat]===meta.id)delete cfg.hatSkinsForOthers[meta.hat];
        }
        cfg.communitySkins=saved;save();
        if(!on){nxHatShopUi();patchWinterHatUi();publishPeerPosition(performance.now());}
    }
    // Forget a deleted public texture locally, including any equipped copy.
    function nxCommunityForget(id){
        const owned=nxCommunityOwned().find(x=>x.id===id);
        nxCommunityCache.delete(id);nxHatImages.delete(id);winterHatImages.delete(id);
        nxCommunityRetry.set(id,Date.now()+60000);
        const favorites=nxSkinFavorites(),kept=favorites.filter(key=>!key.endsWith(':'+id));
        if(kept.length!==favorites.length)cfg.hatSkinFavorites=kept;
        if(owned)nxCommunitySetOwned(owned,false);
        else if(kept.length!==favorites.length)save();
    }
    // New skins retain a complete 128px PNG, with optional standard tEXt
    // alignment metadata. The existing relay validates and stores this chunk
    // unchanged. Old textures without metadata retain their exact placement.
    const nxCommunityLayoutKey='NEXUS.layout\u0000';
    let nxCommunityDraft=null;
    const nxCommunityFitSamples=new Map();
    function nxCommunityLayout(value){
        if(!value||value.v!==2||!Number.isInteger(value.size)||value.size<25||value.size>250||
            !Number.isInteger(value.x)||Math.abs(value.x)>80||!Number.isInteger(value.y)||Math.abs(value.y)>80||
            typeof value.reverse!=='boolean')return null;
        return {v:2,size:value.size,x:value.x,y:value.y,reverse:value.reverse};
    }
    function nxCommunityCRC(bytes,start,end){
        let crc=0xffffffff;
        for(let i=start;i<end;i++){crc^=bytes[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
        return (crc^0xffffffff)>>>0;
    }
    function nxCommunityPngLayout(png){
        try{
            const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
            let found=null;
            for(let pos=8;pos+12<=bytes.length;){
                const len=view.getUint32(pos),end=pos+8+len;
                if(end+4>bytes.length)return null;
                const type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
                if(type==='IDAT'||type==='IEND')break;
                if(type==='tEXt'&&len<=96){
                    const text=String.fromCharCode(...bytes.subarray(pos+8,end));
                    if(text.startsWith(nxCommunityLayoutKey)){
                        if(found||nxCommunityCRC(bytes,pos+4,end)!==view.getUint32(end))return null;
                        const m=text.slice(nxCommunityLayoutKey.length).match(/^2,(\d{1,3}),(-?\d{1,2}),(-?\d{1,2}),([01])$/);
                        if(!m)return null;
                        found=nxCommunityLayout({v:2,size:Number(m[1]),x:Number(m[2]),y:Number(m[3]),reverse:m[4]==='1'});
                        if(!found)return null;
                    }
                }
                pos=end+4;
            }
            return found;
        }catch{return null;}
    }
    function nxCommunityWriteLayout(png,value){
        const layout=nxCommunityLayout(value);if(!layout)throw Error('Invalid skin alignment');
        const src=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
        if(src.length<45||String.fromCharCode(...src.subarray(12,16))!=='IHDR')throw Error('Invalid PNG');
        const payload=nxCommunityLayoutKey+[2,layout.size,layout.x,layout.y,layout.reverse?1:0].join(',');
        const chunk=new Uint8Array(12+payload.length),view=new DataView(chunk.buffer);
        view.setUint32(0,payload.length);
        for(let i=0;i<4;i++)chunk[4+i]='tEXt'.charCodeAt(i);
        for(let i=0;i<payload.length;i++)chunk[8+i]=payload.charCodeAt(i);
        view.setUint32(8+payload.length,nxCommunityCRC(chunk,4,8+payload.length));
        // Insert before IDAT (after the fixed 25-byte IHDR chunk).
        const bytes=new Uint8Array(src.length+chunk.length);
        bytes.set(src.subarray(0,33));bytes.set(chunk,33);bytes.set(src.subarray(33),33+chunk.length);
        let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const result=btoa(raw);if(result.length>90000)throw Error('Skin exceeds upload limit');
        return result;
    }
    function nxCommunityUploadName(value){
        return typeof value==='string'&&value.trim().length>=1&&value.trim().length<=32&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)?value.trim():null;
    }
    function nxCommunityStoredDeflate(raw){
        // RFC 1950/1951 zlib stream with bounded stored blocks. No browser
        // encoder, canvas PNG metadata, or third-party dependency is needed.
        const out=new Uint8Array(2+raw.length+5*Math.ceil(raw.length/65535)+4);
        out[0]=0x78;out[1]=0x01;let p=2,a=1,b=0;
        for(let i=0;i<raw.length;){
            const n=Math.min(65535,raw.length-i),inv=n^65535;
            out[p++]=i+n===raw.length?1:0;out[p++]=n&255;out[p++]=n>>>8;out[p++]=inv&255;out[p++]=inv>>>8;
            out.set(raw.subarray(i,i+n),p);p+=n;i+=n;
        }
        for(const v of raw){a=(a+v)%65521;b=(b+a)%65521;}
        new DataView(out.buffer).setUint32(p,((b<<16)|a)>>>0);
        return out;
    }
    function nxCommunityPngChunk(type,data){
        const bytes=new Uint8Array(12+data.length),v=new DataView(bytes.buffer);
        v.setUint32(0,data.length);for(let i=0;i<4;i++)bytes[4+i]=type.charCodeAt(i);
        bytes.set(data,8);v.setUint32(8+data.length,nxCommunityCRC(bytes,4,8+data.length));return bytes;
    }
    async function nxCommunityEncodeUpload(rgba,layout){
        if(!rgba||rgba.length!==128*128*4)throw Error('Invalid 128 × 128 artwork');
        // Explicit RGBA8 scanlines, filter 0, noninterlaced. Preserve every
        // normalized pixel including alpha, and carry the existing alignment.
        const raw=new Uint8Array(128*(1+128*4));
        for(let y=0;y<128;y++)raw.set(rgba.subarray(y*512,(y+1)*512),y*513+1);
        let packed=null;
        if(typeof CompressionStream==='function'&&typeof Blob==='function'&&typeof Response==='function'){
            try{packed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());}catch{}
        }
        if(!packed||!packed.length||packed.length>65680)packed=nxCommunityStoredDeflate(raw);
        const header=new Uint8Array(13),v=new DataView(header.buffer);v.setUint32(0,128);v.setUint32(4,128);header[8]=8;header[9]=6;
        const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),nxCommunityPngChunk('IHDR',header),nxCommunityPngChunk('IDAT',packed),nxCommunityPngChunk('IEND',new Uint8Array(0))];
        let binary='';for(const part of parts)for(let i=0;i<part.length;i+=8192)binary+=String.fromCharCode(...part.subarray(i,i+8192));
        return nxCommunityWriteLayout(btoa(binary),layout);
    }
    function nxCommunityFullFrame(args,sourceW,sourceH){
        if(!(sourceW>0&&sourceH>0))return null;
        if(args.length===4){
            const [x,y,w,h]=args;
            return [x,y,w,h].every(Number.isFinite)&&w>0&&h>0?{x,y,w,h,cx:x+w/2,cy:y+h/2}:null;
        }
        if(args.length!==8)return null;
        const [sx,sy,sw,sh,x,y,w,h]=args;
        if(!args.every(Number.isFinite)||sw<=0||sh<=0||w<=0||h<=0)return null;
        const fullW=w*sourceW/sw,fullH=h*sourceH/sh,fullX=x-sx*w/sw,fullY=y-sy*h/sh;
        return {x:fullX,y:fullY,w:fullW,h:fullH,cx:fullX+fullW/2,cy:fullY+fullH/2};
    }
    function nxCommunityPlacement(args,sourceW,sourceH,layout){
        const frame=nxCommunityFullFrame(args,sourceW,sourceH);if(!frame||!layout)return null;
        const base=Math.max(frame.w,frame.h),size=base*layout.size/100;
        // The editor is left-facing. Native world sprites use the opposite
        // source frame; shift artwork in that same frame before rotating it.
        const sign=layout.reverse?1:-1,cx=frame.cx+sign*layout.x*base/128,cy=frame.cy+sign*layout.y*base/128;
        const x=cx-size/2,y=cy-size/2;
        const mapped=args.length===4?[x,y,size,size]:[...args.slice(0,4),x+args[0]*size/sourceW,y+args[1]*size/sourceH,args[2]*size/sourceW,args[3]*size/sourceH];
        return layout.reverse?{args:mapped}:nxCommunityWorldTurn(mapped,sourceW,sourceH);
    }
    // Sample the actual local body and native hat drawing geometry. Player
    // body assets use bodyNN / NNbody names; don't capture enemies or scenery.
    let nxCommunityBodySample=null,nxCommunityHatSample=null,nxCommunityFrame=0;
    function nxCommunityBodyAsset(src){
        return typeof src==='string'&&/(?:^|\/)(?:body[_-]?\d+|\d+[_-]?body)\.(?:png|webp|svg)(?:[?#].*)?$/i.test(src);
    }
    function nxCommunityDrawFrame(img,args,m){
        const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        const actual=args.length===2?[...args,w,h]:args;
        const f=nxCommunityFullFrame(actual,w,h);
        if(!f)return null;
        const scale=Math.sqrt(Math.abs(m.a*m.d-m.b*m.c));
        if(!Number.isFinite(scale)||scale<.05||scale>20)return null;
        return {image:img,args:actual.slice(),frame:f,m:{a:m.a,b:m.b,c:m.c,d:m.d,e:m.e,f:m.f},scale,
            x:m.a*f.cx+m.c*f.cy+m.e,y:m.b*f.cx+m.d*f.cy+m.f};
    }
    function nxCommunityRelativeBody(h,b){
        const m=h.m,n=b.m,det=m.a*m.d-m.b*m.c;
        if(!Number.isFinite(det)||Math.abs(det)<.00001)return null;
        // Express the native body draw in the same left-facing coordinates
        // used by the editor (half-turn from the native hat frame).
        const ia=m.d/det,ib=-m.b/det,ic=-m.c/det,id=m.a/det;
        const dx=n.e-h.x,dy=n.f-h.y;
        const matrix=[-(ia*n.a+ic*n.b),-(ib*n.a+id*n.b),-(ia*n.c+ic*n.d),-(ib*n.c+id*n.d),-(ia*dx+ic*dy),-(ib*dx+id*dy)];
        return matrix.every(Number.isFinite)?{image:b.image,args:b.args,matrix}:null;
    }
    function nxCommunityPairFit(){
        const h=nxCommunityHatSample,b=nxCommunityBodySample;
        if(!h||!b||h.life!==b.life||h.frameNo!==b.frameNo||Math.abs(h.at-b.at)>50||
            Math.hypot(h.x-b.x,h.y-b.y)>Math.max(h.scale,b.scale)*85)return false;
        const body=nxCommunityRelativeBody(h,b);if(!body)return false;
        nxCommunityFitSamples.set(h.id,{base:Math.max(h.frame.w,h.frame.h),body,at:h.at,life:h.life});
        return true;
    }
    function nxCommunityCaptureBody(ctx,img,args){
        if(!alive||!ownPosition||!ownPosition.hat||!img||ctx.canvas?.id!=='game-canvas')return;
        const now=performance.now(),id=nxVisualHat(ownPosition.hat);
        const old=nxCommunityFitSamples.get(id);
        if(old?.body&&old.life===creatorLife&&now-old.at<600)return;
        if(nxCommunityBodySample?.frameNo===nxCommunityFrame&&nxCommunityBodySample.life===creatorLife&&now-nxCommunityBodySample.at<50)return;
        if(!nxCommunityBodyAsset(img.currentSrc||img.src||nxHatSource(img)))return;
        const b=nxCommunityDrawFrame(img,args,ctx.getTransform());
        if(!b||Math.max(b.frame.w,b.frame.h)<40||Math.max(b.frame.w,b.frame.h)>180)return;
        const dx=b.x-ctx.canvas.width/2,dy=b.y-ctx.canvas.height/2;
        if(Math.hypot(dx,dy)>b.scale*38)return;
        // Reject nearby competing avatars rather than displaying another skin.
        const x=dx/b.scale,y=dy/b.scale,d=Math.hypot(x,y);
        if(playerDirections.some(p=>Math.hypot(p.x-ownPosition.x-x,p.y-ownPosition.y-y)<d+8))return;
        nxCommunityBodySample={...b,at:now,frameNo:nxCommunityFrame,life:creatorLife};
        nxCommunityPairFit();
    }
    function nxCommunitySampleFit(id,ctx,img,args,now){
        const old=nxCommunityFitSamples.get(id);
        if(old?.body&&old.life===creatorLife&&now-old.at<600)return;
        const h=nxCommunityDrawFrame(img,args,ctx.getTransform());if(!h)return;
        const base=Math.max(h.frame.w,h.frame.h);if(base<20||base>240)return;
        nxCommunityHatSample={...h,id,at:now,frameNo:nxCommunityFrame,life:creatorLife};
        if(!nxCommunityPairFit()&&(!old||old.life!==creatorLife||!old.body)){
            nxCommunityFitSamples.set(id,{base,at:now,life:creatorLife});
        }
    }
    function nxCommunityArtworkBounds(image){
        const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
        if(!w||!h)return null;
        const sample=document.createElement('canvas'),k=Math.min(1,768/Math.max(w,h));
        sample.width=Math.max(1,Math.round(w*k));sample.height=Math.max(1,Math.round(h*k));
        const ctx=sample.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,sample.width,sample.height);
        const d=ctx.getImageData(0,0,sample.width,sample.height).data;
        let x0=sample.width,y0=sample.height,x1=-1,y1=-1;
        for(let y=0;y<sample.height;y++)for(let x=0;x<sample.width;x++)if(d[(y*sample.width+x)*4+3]>16){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
        if(x1<x0||y1<y0)return null;
        const x=Math.max(0,Math.floor(x0*w/sample.width)),y=Math.max(0,Math.floor(y0*h/sample.height));
        return {x,y,w:Math.min(w,Math.ceil((x1+1)*w/sample.width))-x,h:Math.min(h,Math.ceil((y1+1)*h/sample.height))-y};
    }
    function nxCommunityArtFit(w,h,angle){
        const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
        return 124/Math.max(w*c+h*s,w*s+h*c);
    }
    // Preserve decoded, selected textures while checking for public deletion.
    // The catalog uses content-addressed IDs; identical PNGs need no re-decode.
    function nxCommunityPinned(id){
        return cfg.winterHatSkin===id||Object.values(cfg.hatSkins||{}).includes(id);
    }
    function nxCommunityCacheRecord(meta,png){
        if(typeof png!=='string'||png.length>90000||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png))throw Error('Invalid PNG');
        const src='data:image/png;base64,'+png,old=nxCommunityCache.get(meta.id);
        const same=old&&old.src===src&&old.hat===meta.hat;
        const record=same?old:{...meta,src,community:true,layout:nxCommunityPngLayout(png)};
        if(same){record.ownerId=meta.ownerId;record.ownerName=meta.ownerName;}
        record.expires=Date.now()+60000;
        if(old&&!same){nxHatImages.delete(meta.id);winterHatImages.delete(meta.id);}
        nxCommunityCache.delete(meta.id);nxCommunityCache.set(meta.id,record);
        while(nxCommunityCache.size>100){
            let id=null;
            for(const candidate of nxCommunityCache.keys())if(!nxCommunityPinned(candidate)&&candidate!==meta.id){id=candidate;break;}
            if(id===null)break;
            nxCommunityCache.delete(id);nxHatImages.delete(id);winterHatImages.delete(id);
        }
        return record;
    }
    function nxCommunityDrain(){
        while(nxCommunityActive<4&&nxCommunityQueue.length){
            const job=nxCommunityQueue.shift();nxCommunityActive++;
            (async()=>{
                let base;
                try{
                    base=await nxCommunityBase();
                    const data=await nxCommunityFetch(base+'/skins/'+job.id);
                    const meta=nxCommunityMeta(data);
                    if(!meta||meta.id!==job.id)throw Error('Invalid skin');
                    if((nxCommunityRetry.get(job.id)||0)>Date.now()){job.resolve(null);return;}
                    const record=nxCommunityCacheRecord(meta,data.png);
                    nxCommunityRetry.delete(job.id);job.resolve(record);
                    if(cfg.hatSkins?.[record.hat]===record.id||record.hat===14&&cfg.winterHatSkin===record.id){nxHatShopUi();patchWinterHatUi();}
                }catch(error){
                    // A missing directory/config is not a deleted skin.
                    if(base&&error?.status===404)nxCommunityForget(job.id);
                    else nxCommunityRetry.set(job.id,Date.now()+30000);
                    while(nxCommunityRetry.size>150)nxCommunityRetry.delete(nxCommunityRetry.keys().next().value);
                    job.resolve(null);
                }finally{nxCommunityJobs.delete(job.id);nxCommunityActive--;nxCommunityDrain();}
            })();
        }
    }
    function nxCommunityLoad(id){
        if(!nxCommunityId(id))return Promise.resolve(null);
        const old=nxCommunityCache.get(id);
        if(old&&old.expires>Date.now())return Promise.resolve(old);
        if(nxCommunityJobs.has(id))return nxCommunityJobs.get(id);
        if((nxCommunityRetry.get(id)||0)>Date.now()||nxCommunityQueue.length>=64)return Promise.resolve(null);
        let resolve;const promise=new Promise(r=>resolve=r);
        nxCommunityJobs.set(id,promise);nxCommunityQueue.push({id,resolve});nxCommunityDrain();return promise;
    }
    function nxCommunityLookup(id,hat){
        if(!nxCommunityId(id)||!nxCommunityHat(hat))return null;
        const old=nxCommunityCache.get(id);
        if(old){
            if(old.hat!==hat)return null;
            // Do not fall back to the original hat on TTL expiry, slow
            // network, or a temporary 429/5xx. Confirmed 404 still removes it.
            if(old.expires<=Date.now()&&!nxCommunityJobs.has(id)&&(nxCommunityRetry.get(id)||0)<=Date.now())void nxCommunityLoad(id);
            return old;
        }
        if(!nxCommunityJobs.has(id)&&(nxCommunityRetry.get(id)||0)<=Date.now())void nxCommunityLoad(id);
        return null;
    }
    function nxCommunityPeerId(wearer,hat,self,peers,now){
        if(!wearer||wearer.id===self)return null;
        const exact=[...peers.values()].filter(p=>validGamePlayerId(p.gameId)&&p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500);
        if(exact.length!==1)return null;
        if(nxBlockedUsers.has(exact[0].accountId))return nxBlockedSkin(exact[0].accountId,hat);
        const gear=exact[0].gear;
        if(!Array.isArray(gear)||gear[0]!==hat||!nxCommunityId(gear[1]))return null;
        return nxCommunityVisiblePeerSkin(gear[1],hat);
    }
    function nxHatChoice(id){
        const selected=cfg.hatSkins?.[id];
        if(nxCommunityId(selected))return nxCommunityInstalled(selected,id)?nxCommunityLookup(selected,id):null;
        const skins=nxHatCatalog.get(id)||[];
        return skins.find(x=>x.id===selected)||null;
    }
    function validatedPeerGear(value){
        if(!Array.isArray(value)||value.length!==2||!nxCommunityHat(value[0])||typeof value[1]!=='string')return null;
        if(nxCommunityId(value[1]))return [value[0],value[1]];
        if(value[0]===14)return null;
        const skin=nxHatCatalog.get(value[0])?.find(s=>s.id===value[1]);
        return skin?[value[0],skin.id]:null;
    }
    function ownPeerGear(){
        const id=ownPosition?.hat;
        if(nxVisualHat(id)===14){const winter=selectedWinterSkin();if(winter.community)return [14,winter.id];}
        const skin=nxHatChoice(id);
        return skin&&id>=1&&id<=11?[id,skin.id]:null;
    }
    // Local cosmetics only. Never publish this preference or override a
    // recognized peer, including peers who selected their original hat.
    function nxOthersSkinChoice(hat){
        const id=cfg.hatSkinsForOthers?.[hat];
        if(typeof id!=='string'||id==='original')return null;
        if(nxCommunityId(id))return nxCommunityInstalled(id,hat)?id:null;
        return (hat===14?ALL_WINTER_SKINS:nxHatCatalog.get(hat))?.some(s=>s.id===id)?id:null;
    }
    function nxSetOthersSkin(hat,id){
        if(!nxCommunityHat(hat))return false;
        if(id!=='original'&&!(nxCommunityId(id)?nxCommunityInstalled(id,hat):
            (hat===14?ALL_WINTER_SKINS:nxHatCatalog.get(hat))?.some(s=>s.id===id)))return false;
        const prior=nxOthersSkinChoice(hat);
        if(!cfg.hatSkinsForOthers||typeof cfg.hatSkinsForOthers!=='object'||Array.isArray(cfg.hatSkinsForOthers))cfg.hatSkinsForOthers={};
        if(id==='original'||prior===id)delete cfg.hatSkinsForOthers[hat];
        else cfg.hatSkinsForOthers[hat]=id;
        save();return true;
    }
    function nxNonPeerSkin(hat,wearer,self,peers,now){
        const id=nxOthersSkinChoice(hat);
        if(!id||!wearer||wearer.id===self||!validGamePlayerId(wearer.id)||
            !cfg.nexusPeers||!cfg.nexusPublicConsent||peerSocket?.readyState!==1)return null;
        // Exact IDs take precedence over coordinate matches. For older
        // peers without IDs, also protect possible nearby matches.
        for(const p of peers.values()){
            if(now<p.at||now-p.at>3500)continue;
            if(validGamePlayerId(p.gameId)){
                if(p.gameId===wearer.id)return null;
            }else if(!Number.isFinite(wearer.x)||!Number.isFinite(wearer.y)||
                Math.hypot(wearer.x-p.x,wearer.y-p.y)<=350)return null;
        }
        return nxCommunityId(id)?nxCommunityVisiblePeerSkin(id,hat):id;
    }
    function nxPeerSkinForWearer(id,wearer,self,own,peers,now){
        if(!wearer)return null;
        if(wearer.id===self)return own?.hat===id?nxHatChoice(id)?.id||null:null;
        if(wearer.hat!==id)return null;
        const exact=[...peers.values()].filter(p=>validGamePlayerId(p.gameId)&&p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500);
        if(exact.length===0)return nxNonPeerSkin(id,wearer,self,peers,now);
        if(exact.length!==1)return null;
        if(nxBlockedUsers.has(exact[0].accountId))return nxBlockedSkin(exact[0].accountId,id);
        const gear=validatedPeerGear(exact[0].gear);
        if(gear?.[0]!==id)return null;
        return nxCommunityId(gear[1])?nxCommunityVisiblePeerSkin(gear[1],id):gear[1];
    }
    function nxHatImage(id,skinId=nxHatChoice(id)?.id){
        const skin=nxCommunityId(skinId)?nxCommunityLookup(skinId,id):nxHatCatalog.get(id)?.find(s=>s.id===skinId);if(!skin)return null;
        if(!nxHatImages.has(skin.id)){const image=new Image();image.src=skin.src;nxHatImages.set(skin.id,image);}
        return nxHatImages.get(skin.id);
    }
    // Protocol IDs and image filenames are independent. Learn the actual
    // asset from the native shop row identified by its exact equipment name.
    function nxAssetKey(raw){
        if(typeof raw!=='string'||!raw)return null;
        try{
            const u=new URL(raw,document.baseURI);
            return /^https?:$/.test(u.protocol)&&/\.(?:png|webp|svg|jpe?g)$/i.test(u.pathname)?u.origin+u.pathname:null;
        }catch{return null;}
    }
    function nxHatSource(img){
        if(!img||typeof img!=='object')return null;
        return nxHatBitmapSources.get(img)||nxAssetKey(img.currentSrc||img.src||'');
    }
    function nxHatRowIcon(row){
        const imgs=[...row.querySelectorAll('img')].filter(el=>!el.closest('button,.hat_action_button,.action'));
        const candidates=imgs.map(el=>({el,raw:el.currentSrc||el.getAttribute('src'),background:false})).filter(v=>nxAssetKey(v.raw));
        if(candidates.length===1)return candidates[0];
        if(candidates.length)return null;
        const backgrounds=[...row.querySelectorAll('[style]')].filter(el=>!el.closest('button,.hat_action_button,.action')).map(el=>{
            const match=(el.style.backgroundImage||'').match(/^url\(\s*(['"]?)(.*?)\1\s*\)$/i);
            return {el,raw:match?.[2],background:true};
        }).filter(v=>nxAssetKey(v.raw));
        return backgrounds.length===1?backgrounds[0]:null;
    }
    function nxReadNativeHatRows(content){
        const entries=new Map(),ambiguous=new Set();
        if(!content)return entries;
        for(const row of content.querySelectorAll('.menu-item')){
            const name=row.querySelector('.header')?.textContent.trim().toLowerCase();
            const family=NX_HAT_FAMILIES.find(f=>f[1].toLowerCase()===name);
            const icon=family&&nxHatRowIcon(row);
            if(!family||!icon)continue;
            const id=family[0];
            if(entries.has(id)){entries.delete(id);ambiguous.add(id);continue;}
            if(!ambiguous.has(id))entries.set(id,{...icon,key:nxAssetKey(icon.raw),row});
        }
        const counts=new Map();
        for(const v of entries.values())counts.set(v.key,(counts.get(v.key)||0)+1);
        for(const [id,v] of entries)if(counts.get(v.key)!==1)entries.delete(id);
        return entries;
    }
    function nxHatAssetId(img){
        const key=nxHatSource(img);if(!key)return null;
        for(const [id,entry] of nxNativeHatAssets)if(entry.key===key&&nxCommunityHat(id))return id;
        return null;
    }
    function nxNativeOriginal(id){return nxNativeHatAssets.get(id)?.raw||null;}
    // Stored community PNGs face left in the editor. The reported game
    // orientation needs a half-turn relative to that preview. Correct only
    // the world draw, leaving shared IDs, editor and bundled hats intact.
    function nxCommunityWorldTurn(args,sourceW,sourceH){
        const d=args.length===8?args.slice(4):args;
        if(d.length!==4||!d.every(Number.isFinite))return null;
        const [x,y,w,h]=d;
        let mapped=args,cx=x+w/2,cy=y+h/2;
        if(args.length===8){
            const [sx,sy,sw,sh]=args;
            if(!sw||!sh||!sourceW||!sourceH)return null;
            cx=x+(sourceW/2-sx)*w/sw;
            cy=y+(sourceH/2-sy)*h/sh;
            mapped=[sourceW-sx-sw,sourceH-sy-sh,sw,sh,2*cx-x-w,2*cy-y-h,w,h];
        }
        return {args:mapped,turn:{cx,cy}};
    }
    function nxCommunityOwnWearer(targets,own,screenX,screenY,W,H,scale,self,now,hat,history,tracks){
        if(!own||own.hat!==hat||!validGamePlayerId(self)||!(scale>=.05&&scale<=20))return null;
        const x=(screenX-W/2)/scale,y=(screenY-H/2)/scale,d=x*x+y*y;
        if(!Number.isFinite(d)||d>76*76)return null;
        // A near-center draw of our equipped hat is strong evidence. Do not
        // compete with another player's position if they wear a different hat.
        // Leave ambiguous same-hat overlap to the existing conservative tracker.
        for(const p of targets){
            if(p.hat!==hat)continue;
            const px=p.x-own.x,py=p.y-own.y;
            if((px-x)**2+(py-y)**2<=(Math.sqrt(d)+40)**2)return null;
            for(let i=history.length-1;i>=0;i--){
                const sample=history[i];if(now-sample.at>340||now<sample.at)break;
                const point=sample.points.get(p.id);
                if(point&&(point.x-x)**2+(point.y-y)**2<=(Math.sqrt(d)+40)**2)return null;
            }
        }
        tracks.set(self,{x,y,at:now,confirmedAt:now});
        return {id:self,x:own.x,y:own.y,hat};
    }

    // AI world artwork is split into a face and the native animated hands.
    // The full two-hand SVG remains untouched in the shop, catalog and relay.
    const nxAiPartsCache=new Map();
    const nxAiRenderStats={body:0,hat:0,hands:0,duplicate:0,ambiguous:0};
    function nxAiWorldParts(skin){
        if(!skin||skin.authorSource!=='ai'||!skin.src?.startsWith('data:image/svg+xml;charset=utf-8,'))return null;
        const old=nxAiPartsCache.get(skin.id);if(old?.src===skin.src)return old;
        let svg;try{svg=decodeURIComponent(skin.src.slice(skin.src.indexOf(',')+1));}catch{return null;}
        const group=svg.match(/<g data-nx-hands="2">([\s\S]*?)<\/g>/);
        if(!group)return null;
        const circles=[...group[1].matchAll(/<circle\b[^>]*\/>/g)].map(m=>m[0]);
        if(circles.length!==2)return null;
        const hand=circles[0],fill=hand.match(/\bfill="(#[0-9a-f]{6})"/i)?.[1],stroke=hand.match(/\bstroke="(#[0-9a-f]{6})"/i)?.[1];
        if(!fill||!stroke)return null;
        const url=markup=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup);
        const headImage=new Image(),handImage=new Image();
        headImage.src=url(svg.replace(group[0],''));
        handImage.src=url('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="'+fill+'" stroke="'+stroke+'" stroke-width="8"/></svg>');
        const result={src:skin.src,headImage,handImage};
        nxAiPartsCache.set(skin.id,result);return result;
    }
    function nxAiReady(image){return !!(image?.complete&&image.naturalWidth&&image.naturalHeight);}
    // Each wearer owns a separate draw record. Local and remote cosmetics
    // use exactly the same decoded parts and placement; never share a pending
    // body/hat flag between players.
    const nxAiBodyPending=new Map();
    function nxAiBodyPair(stage,id,skinId,frame,life,now,wearerId){
        const p=nxAiBodyPending.get(wearerId);
        if(p&&p.id===id&&p.skinId===skinId&&p.frame===frame&&p.life===life&&now>=p.at){
            nxAiRenderStats.duplicate++;return true;
        }
        nxAiBodyPending.set(wearerId,{stage,id,skinId,frame,life,at:now});
        return false;
    }
    function nxAiLayerWearer(b,W,H,own,targets,self,now,history,kind){
        if(!b||!own||!(b.scale>=.05&&b.scale<=20))return null;
        const size=Math.max(b.frame.w,b.frame.h),ratio=b.frame.w/b.frame.h,hand=kind==='hand';
        if(hand?(size<8||size>70||ratio<.65||ratio>1.55):(size<40||size>180))return null;
        const x=(b.x-W/2)/b.scale,y=(b.y-H/2)/b.scale;
        if(!Number.isFinite(x)||!Number.isFinite(y))return null;
        const candidates=[];
        for(const target of [{...own,id:self},...targets]){
            const current={x:target.x-own.x,y:target.y-own.y};
            const live=Math.hypot(current.x-x,current.y-y);
            let d=live,prev=current;
            for(let i=history.length-1;i>=0;i--){
                const sample=history[i];if(now<sample.at||now-sample.at>340)break;
                const point=sample.points.get(target.id);if(!point||Math.hypot(point.x-prev.x,point.y-prev.y)>360)break;
                d=Math.min(d,winterSegmentDistance(x,y,prev,point));prev=point;
            }
            candidates.push({target,d,live});
        }
        candidates.sort((a,b)=>a.d-b.d||a.live-b.live);
        const first=candidates[0],second=candidates[1],limit=hand?85:52,margin=hand?24:22;
        if(!first||first.d>limit||second&&second.d-first.d<margin)return null;
        return first.target;
    }
    function nxAiSelection(wearer,now){
        if(!alive||!ownPosition||!validGamePlayerId(myId)||!wearer||now-lastPlayerTick>1000)return null;
        const nativeId=wearer.id===myId?ownPosition.hat:wearer.hat;
        const id=nxVisualHat(nativeId);
        if(!id||id!==14&&!nxNativeHatAssets.has(id))return null;
        if(nxShopReady(nxShopFor(wearer,now),0))return null;
        const local=wearer.id===myId;
        if(local&&nxCommunityDraft?.hat===id)return null;
        let skin;
        if(local)skin=id===14?selectedWinterSkin():nxHatChoice(id);
        else{
            if(!cfg.nexusPeers||!cfg.nexusPublicConsent||peerSocket?.readyState!==1)return null;
            const skinId=id===14?skinForWearer(wearer,myId,playerDirections,nexusPeers,now,'original'):
                nxPeerSkinForWearer(id,wearer,myId,ownPosition,nexusPeers,now);
            skin=(id===14?ALL_WINTER_SKINS:nxHatCatalog.get(id))?.find(s=>s.id===skinId);
        }
        if(skin?.authorSource!=='ai'||!skin.worldFit)return null;
        const parts=nxAiWorldParts(skin);
        if(!parts||!nxAiReady(parts.headImage)||!nxAiReady(parts.handImage))return null;
        return {id,skin,parts};
    }
    function nxAiBodyDraw(ctx,img,args,body=null){
        if(ctx.canvas?.id!=='game-canvas'||!img||!alive||!ownPosition)return null;
        const source=img.currentSrc||img.src||nxHatSource(img);
        if(!nxCommunityBodyAsset(source))return null;
        const now=performance.now(),b=body?.b||nxCommunityDrawFrame(img,args,ctx.getTransform());
        const wearer=body?.wearer||nxAiLayerWearer(b,ctx.canvas.width,ctx.canvas.height,ownPosition,playerDirections,myId,now,winterPositionHistory,'body');
        if(!wearer){nxAiRenderStats.ambiguous++;return null;}
        const chosen=nxAiSelection(wearer,now);if(!chosen)return null;
        const {id,skin,parts}=chosen,image=parts.headImage;
        const f=b.frame,iw=image.naturalWidth,ih=image.naturalHeight;
        const mapped=nxFitAiHat([f.x,f.y,f.w,f.h],iw,ih,{...skin.worldFit,scale:1});
        if(nxAiBodyPair('body',id,skin.id,nxCommunityFrame,creatorLife,now,wearer.id))return {skip:true};
        nxAiRenderStats.body++;return {image,args:mapped};
    }
    function nxAiHatPair(id,skinId,wearerId,image,args){
        const now=performance.now();
        const wearer=wearerId===myId?{...ownPosition,id:myId}:playerDirections.find(p=>p.id===wearerId);
        const chosen=nxAiSelection(wearer,now);
        // Same fallback on both clients; never stack a complete SVG over
        // a native body just because remote world parts are still loading.
        if(chosen?.id!==id||chosen.skin.id!==skinId)return null;
        if(nxAiBodyPair('hat',id,skinId,nxCommunityFrame,creatorLife,now,wearerId))return {skip:true};
        nxAiRenderStats.hat++;
        return {image:chosen.parts.headImage,args};
    }
    function nxAiHandAsset(src){
        return typeof src==='string'&&/(?:^|\/)(?:arm[_-]?\d+|hands?(?:[_-]?\d+)?|\d+[_-]?hands?|(?:left|right)[_-]?hand(?:[_-]?\d+)?|hand[_-]?(?:left|right)(?:[_-]?\d+)?)\.(?:png|webp|svg)(?:[?#].*)?$/i.test(src);
    }
    function nxAiHandDraw(ctx,img,args){
        if(ctx.canvas?.id!=='game-canvas'||!img||!alive||!ownPosition||!nxAiHandAsset(img.currentSrc||img.src||nxHatSource(img)))return null;
        const now=performance.now(),b=nxCommunityDrawFrame(img,args,ctx.getTransform());
        const wearer=nxAiLayerWearer(b,ctx.canvas.width,ctx.canvas.height,ownPosition,playerDirections,myId,now,winterPositionHistory,'hand');
        const chosen=nxAiSelection(wearer,now);if(!chosen)return null;
        const image=chosen.parts.handImage,w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        if(!w||!h)return null;
        const actual=args.length===2?[...args,w,h]:args;
        const mapped=actual.length===8?[actual[0]*image.naturalWidth/w,actual[1]*image.naturalHeight/h,actual[2]*image.naturalWidth/w,actual[3]*image.naturalHeight/h,...actual.slice(4)]:actual.slice();
        // Preserve the game's own hand transform, attack motion, depth and size.
        nxAiRenderStats.hands++;return {image,args:mapped};
    }

    function nxHatDraw(ctx,img,args){
        const id=nxHatAssetId(img);
        if(id===null||id===14)return null;
        let skinId=nxHatChoice(id)?.id,draft=null,wearerId=null;
        const shop=ctx.canvas?.id!=='game-canvas'&&!!ctx.canvas?.closest?.('#hat-menu');
        if(!shop){
            if(ctx.canvas?.id!=='game-canvas'||!alive||!ownPosition||performance.now()-lastPlayerTick>1000)return null;
            const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
            const dest=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?args.slice(4):null;
            if(!dest||!dest.every(Number.isFinite))return null;
            const [x,y,dw,dh]=dest,m=ctx.getTransform(),scale=Math.sqrt(Math.abs(m.a*m.d-m.b*m.c));
            const cx=x+dw/2,cy=y+dh/2,now=performance.now();
            const screenX=m.a*cx+m.c*cy+m.e,screenY=m.b*cx+m.d*cy+m.f,W=ctx.canvas.width,H=ctx.canvas.height;
            const wearer=nxCommunityOwnWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,id,winterPositionHistory,winterRenderTracks)||
                resolveWinterWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,winterPositionHistory,winterRenderTracks);
            const peers=cfg.nexusPeers&&cfg.nexusPublicConsent&&peerSocket?.readyState===1?nexusPeers:new Map();
            wearerId=wearer?.id??null;
            skinId=nxPeerSkinForWearer(id,wearer,myId,ownPosition,peers,now);
            if(wearer?.id===myId&&ownPosition?.hat===id){
                nxCommunitySampleFit(id,ctx,img,args,now);
                if(nxCommunityDraft?.hat===id)draft=nxCommunityDraft;
            }
        }
        if(!skinId&&!draft)return null;
        const image=draft?.image||nxHatImage(id,skinId),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        const iw=image?.naturalWidth||image?.width,ih=image?.naturalHeight||image?.height;
        if(!image||(!draft&&!image.complete)||!iw||!ih||!w||!h)return null;
        const mapped=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?[args[0]*iw/w,args[1]*ih/h,args[2]*iw/w,args[3]*ih/h,...args.slice(4)]:null;
        const layout=draft?.layout||nxCommunityCache.get(skinId)?.layout;
        if(mapped&&!shop&&layout){const fit=nxCommunityPlacement(mapped,iw,ih,layout);if(fit)return {image,...fit};}
        if(mapped&&!shop&&!draft){
            const fit=nxHatCatalog.get(id)?.find(s=>s.id===skinId)?.worldFit;
            if(fit)return nxAiHatPair(id,skinId,wearerId,image,nxFitAiHat(mapped,iw,ih,fit));
        }
        if(mapped&&!shop&&id===5&&skinId==='spike-rhino-beetle')return {image,args:nxFitHappyFace(mapped,image.naturalWidth,image.naturalHeight)};
        if(mapped&&!shop&&nxCommunityId(skinId)){
            const turned=nxCommunityWorldTurn(mapped,image.naturalWidth,image.naturalHeight);
            if(turned)return {image,...turned};
        }
        return mapped?{image,args:mapped}:null;
    }
    // Keep the Happy Face sprite closer to the native hat footprint to
    // reduce overlap with held weapons. Shop and clipboard art are unchanged.
    function nxFitAiHat(args,sourceW,sourceH,fit){
        if(!fit||!Number.isFinite(fit.scale)||fit.scale<=0||fit.scale>1)return args;
        const frame=nxCommunityFullFrame(args,sourceW,sourceH);
        if(!frame)return args;
        const anchorX=Number.isFinite(fit.anchorX)?Math.max(0,Math.min(1,fit.anchorX)):.5;
        const anchorY=Number.isFinite(fit.anchorY)?Math.max(0,Math.min(1,fit.anchorY)):.5;
        // Uniform scale, no stretching. Stay inside the native draw rectangle,
        // even when its aspect ratio differs from the square source sprite.
        const unit=Math.min(frame.w/sourceW,frame.h/sourceH)*fit.scale;
        const w=sourceW*unit,h=sourceH*unit;
        const x=Math.max(frame.x,Math.min(frame.x+frame.w-w,frame.cx-w*anchorX));
        const y=Math.max(frame.y,Math.min(frame.y+frame.h-h,frame.cy-h*anchorY));
        if(args.length===4)return [x,y,w,h];
        return [...args.slice(0,4),x+args[0]*unit,y+args[1]*unit,args[2]*unit,args[3]*unit];
    }
    function nxFitHappyFace(args,sourceW,sourceH){
        const scale=1.07,offsetX=.055,offsetY=-.055;
        if(args.length===4){
            const [x,y,w,h]=args;
            return [x+w*(offsetX-(scale-1)/2),y+h*(offsetY-(scale-1)/2),w*scale,h*scale];
        }
        if(args.length===8){
            const [sx,sy,sw,sh,x,y,w,h]=args;
            if(!sw||!sh||!sourceW||!sourceH)return args;
            const fullW=w*sourceW/sw,fullH=h*sourceH/sh;
            const relativeX=sx/sourceW,relativeY=sy/sourceH;
            return [sx,sy,sw,sh,x+fullW*(offsetX+(scale-1)*(relativeX-.5)),y+fullH*(offsetY+(scale-1)*(relativeY-.5)),w*scale,h*scale];
        }
        return args;
    }
    const nxMarkedHatIcons=new Set();
    function nxHatShopUi(){
        let style=get('aio-nx-hat-style');
        if(!style){style=document.createElement('style');style.id='aio-nx-hat-style';(document.head||document.documentElement).append(style);}
        const content=get('hat_menu_content'),entries=nxReadNativeHatRows(content);
        if(content&&content.querySelector('.menu-item')){
            nxNativeHatAssets.clear();
            for(const [id,entry] of entries)nxNativeHatAssets.set(id,entry);
        }
        const css=[],active=new Set();
        for(const [id,entry] of entries){
            if(id===14)continue;
            const skin=nxHatChoice(id);if(!skin)continue;
            const el=entry.el,mark='nx-hat-'+id;
            if(el.getAttribute('data-nx-native-hat')!==mark)el.setAttribute('data-nx-native-hat',mark);
            active.add(el);nxMarkedHatIcons.add(el);
            const selector='#hat-menu [data-nx-native-hat="'+mark+'"]',url='url('+JSON.stringify(skin.src)+')';
            css.push(selector+'{'+(entry.background?'background-image:'+url+'!important;background-size:contain!important;background-repeat:no-repeat!important':'content:'+url+'!important;object-fit:contain!important')+'}');
        }
        for(const el of nxMarkedHatIcons)if(!active.has(el)){el.removeAttribute('data-nx-native-hat');nxMarkedHatIcons.delete(el);}
        const value=css.join('\n');if(style.textContent!==value)style.textContent=value;
        for(const image of document.querySelectorAll('#aio-hat-skins img[data-nx-original]')){
            const src=nxNativeOriginal(Number(image.dataset.nxOriginal));
            if(src){if(image.getAttribute('src')!==src)image.setAttribute('src',src);image.style.visibility='visible';}
            else {image.removeAttribute('src');image.style.visibility='hidden';}
        }
    }

    const winterHatImages=new Map(), winterHatBitmaps=new WeakSet();
    const ALL_WINTER_SKINS=WINTER_HAT_SKINS;
    // Remove retired bundled AI selections/favorites, never community IDs.
    function nxCleanRetiredSkins(){
        let changed=false;
        if(!validWinterSkin(cfg.winterHatSkin)&&!nxCommunityId(cfg.winterHatSkin)){cfg.winterHatSkin='original';changed=true;}
        if(cfg.hatSkins&&typeof cfg.hatSkins==='object'){
            for(const [hat,id] of Object.entries(cfg.hatSkins))if(id!=='original'&&!nxCommunityId(id)&&!nxHatCatalog.get(Number(hat))?.some(x=>x.id===id)){cfg.hatSkins[hat]='original';changed=true;}
        }
        if(Array.isArray(cfg.hatSkinFavorites)){
            const kept=cfg.hatSkinFavorites.filter(key=>{
                if(typeof key!=='string')return false;
                const [hat,id]=key.split(':');
                if(nxCommunityId(id)||id==='original')return true;
                return Number(hat)===14?validWinterSkin(id):!!nxHatCatalog.get(Number(hat))?.some(x=>x.id===id);
            });
            if(kept.length!==cfg.hatSkinFavorites.length){cfg.hatSkinFavorites=kept;changed=true;}
        }
        if(changed)save();
    }
    nxCleanRetiredSkins();
    let hatSkinDraws=0;
    function validWinterSkin(id){return typeof id==='string'&&ALL_WINTER_SKINS.some(s=>s.id===id);}
    function selectedWinterSkin(){
        const id=cfg.winterHatSkin;
        if(nxCommunityId(id)&&nxCommunityInstalled(id,14))return nxCommunityLookup(id,14)||ALL_WINTER_SKINS[0];
        return ALL_WINTER_SKINS.find(s=>s.id===id)||ALL_WINTER_SKINS[0];
    }
    function winterHatImage(id){
        const skin=nxCommunityId(id)?nxCommunityLookup(id,14):ALL_WINTER_SKINS.find(s=>s.id===id);
        if(!skin)return null;
        if(!winterHatImages.has(id)){
            const image=new Image();image.src=skin.src;winterHatImages.set(id,image);
        }
        return winterHatImages.get(id);
    }
    function isWinterHatSource(img){
        if(!img||typeof img!=='object')return false;
        if(winterHatBitmaps.has(img))return true;
        const path=img.currentSrc||img.src;
        if(typeof path!=='string')return false;
        const filename=path.split(/[?#]/)[0].split('/').pop().toLowerCase();
        return filename==='hat_14.webp'||filename==='hat_14.png';
    }
    if(typeof window.createImageBitmap==='function'){
        const originalBitmap=window.createImageBitmap;
        window.createImageBitmap=function(source,...args){
            const result=Reflect.apply(originalBitmap,this,[source,...args]);
            if(args.length>1)return result;
            const key=nxHatSource(source),winter=isWinterHatSource(source);
            if(!key&&!winter)return result;
            return result.then(bitmap=>{if(winter)winterHatBitmaps.add(bitmap);if(key)nxHatBitmapSources.set(bitmap,key);return bitmap;});
        };
    }


    // Match interpolated sprite positions against a short, relative-coordinate
    // history. Both the local camera and remote entities are interpolated by
    // the game, so the latest packet alone is not a reliable draw coordinate.
    const winterPositionHistory=[],winterRenderTracks=new Map();
    function resetWinterTracking(){winterPositionHistory.length=0;winterRenderTracks.clear();}
    function recordWinterPositions(now){
        if(!ownPosition||!validGamePlayerId(myId)){resetWinterTracking();return;}
        const points=new Map([[myId,{x:0,y:0}]]);
        for(const target of playerDirections)points.set(target.id,{x:target.x-ownPosition.x,y:target.y-ownPosition.y});
        winterPositionHistory.push({at:now,points});
        while(winterPositionHistory.length>10||winterPositionHistory[0].at<now-340)winterPositionHistory.shift();
        for(const [id,t] of winterRenderTracks)if(!points.has(id)||now-t.confirmedAt>400)winterRenderTracks.delete(id);
    }
    function winterSegmentDistance(x,y,a,b){
        const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
        const t=den?Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/den)):0;
        return Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
    }
    function resolveWinterWearer(targets,own,screenX,screenY,W,H,scale,self,now,history,tracks){
        if(!own||!Number.isFinite(scale)||scale<0.05||scale>20)return null;
        const x=(screenX-W/2)/scale,y=(screenY-H/2)/scale;
        if(!Number.isFinite(x)||!Number.isFinite(y))return null;
        const candidates=[];
        for(const target of [{id:self,x:own.x,y:own.y},...targets]){
            const current={x:target.x-own.x,y:target.y-own.y};
            const liveDistance=Math.hypot(current.x-x,current.y-y);
            let d=liveDistance,prev=current;
            for(let i=history.length-1;i>=0;i--){
                const sample=history[i];
                if(now-sample.at>340||now<sample.at)break;
                const point=sample.points.get(target.id);
                if(!point)break;
                // Do not interpolate a teleport or a respawn across the map.
                if(Math.hypot(point.x-prev.x,point.y-prev.y)>360)break;
                d=Math.min(d,winterSegmentDistance(x,y,prev,point));
                prev=point;
            }
            candidates.push({target,d,liveDistance});
        }
        candidates.sort((a,b)=>a.d-b.d||a.liveDistance-b.liveDistance);
        const first=candidates[0],second=candidates[1];
        if(first&&first.d<=76&&(!second||second.d-first.d>=18)){
            tracks.set(first.target.id,{x,y,at:now,confirmedAt:now});
            return first.target;
        }
        // Short hysteresis: retain a recently confirmed identity for smooth
        // motion, but never override a clearly competing current player.
        const held=[];
        for(const c of candidates){
            const track=tracks.get(c.target.id);
            if(!track||now-track.confirmedAt>220||now-track.at>110||c.d>125)continue;
            const shift=Math.hypot(x-track.x,y-track.y);
            if(shift>55)continue;
            if(candidates.some(other=>other!==c&&other.d+25<c.d))continue;
            held.push({c,track,shift});
        }
        held.sort((a,b)=>a.shift-b.shift);
        if(held.length&&(!held[1]||held[1].shift-held[0].shift>=22)){
            const {c,track}=held[0];
            tracks.set(c.target.id,{x,y,at:now,confirmedAt:track.confirmedAt});
            return c.target;
        }
        return null;
    }
    function skinForWearer(wearer,self,targets,peers,now,ownSkin){
        if(!wearer)return 'original';
        if(wearer.id===self)return ownSkin;
        // Once the native wearer is identified, use its temporary game ID
        // rather than requiring relay coordinates to match every rendered frame.
        // Expire with the same lifetime as the existing peer connection.
        const exact=[...peers.values()].filter(p=>validGamePlayerId(p.gameId)&&p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500);
        if(exact.length===1){
            if(nxBlockedUsers.has(exact[0].accountId))return nxBlockedSkin(exact[0].accountId,14)||'original';
            const gear=exact[0].gear;if(gear?.[0]===14&&nxCommunityId(gear[1]))return nxCommunityVisiblePeerSkin(gear[1],14)||'original';
            return validWinterSkin(exact[0].hatSkin)?exact[0].hatSkin:'original';
        }
        if(exact.length>1)return 'original';
        // Old clients without a game ID remain compatible with the original
        // conservative coordinate matching. Do not mix in other explicit IDs.
        const legacy=new Map([...peers].filter(([,p])=>!validGamePlayerId(p.gameId)));
        const matches=matchNexusPlayers(targets,legacy,now,self);
        for(const [id,target] of matches)if(target.id===wearer.id){
            const peer=legacy.get(id);
            if(nxBlockedUsers.has(peer?.accountId))return nxBlockedSkin(peer.accountId,14)||'original';
            return validWinterSkin(peer?.hatSkin)?peer.hatSkin:'original';
        }
        return nxVisualHat(wearer.hat)===14?nxNonPeerSkin(14,wearer,self,peers,now)||'original':'original';
    }
    let hatSkinUnmatched=0;
    function winterHatDraw(ctx,img,args){
        if(!isWinterHatSource(img))return null;
        const shopCanvas=ctx.canvas?.id!=='game-canvas'&&!!ctx.canvas?.closest?.('#hat-menu');
        if(!shopCanvas&&(ctx.canvas?.id!=='game-canvas'||!alive||!ownPosition||!validGamePlayerId(myId)))return null;
        const now=performance.now();
        if(!shopCanvas&&now-lastPlayerTick>1000)return null;
        const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        if(!w||!h)return null;
        const dest=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?args.slice(4):null;
        if(!dest||!dest.every(Number.isFinite))return null;
        const [x,y,dw,dh]=dest;
        let skinId=selectedWinterSkin().id,draft=null,wearerId=null;
        if(!shopCanvas){
            const matrix=ctx.getTransform(),scale=Math.sqrt(Math.abs(matrix.a*matrix.d-matrix.b*matrix.c));
            const cx=x+dw/2,cy=y+dh/2;
            const screenX=matrix.a*cx+matrix.c*cy+matrix.e,screenY=matrix.b*cx+matrix.d*cy+matrix.f;
            const W=ctx.canvas.width,H=ctx.canvas.height,nativeId=nxVisualHat(ownPosition.hat)===14?ownPosition.hat:14;
            const wearer=nxCommunityOwnWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,nativeId,winterPositionHistory,winterRenderTracks)||
                resolveWinterWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,winterPositionHistory,winterRenderTracks);
            if(!wearer){hatSkinUnmatched++;return null;}
            const peers=cfg.nexusPeers&&cfg.nexusPublicConsent&&peerSocket?.readyState===1?nexusPeers:new Map();
            wearerId=wearer.id;
            skinId=skinForWearer(wearer,myId,playerDirections,peers,now,selectedWinterSkin().id);
            if(wearer.id===myId){nxCommunitySampleFit(14,ctx,img,args,now);if(nxCommunityDraft?.hat===14)draft=nxCommunityDraft;}
        }
        if(skinId==='original'&&!draft)return null;
        const image=draft?.image||winterHatImage(skinId),iw=image?.naturalWidth||image?.width,ih=image?.naturalHeight||image?.height;
        if(!image||(!draft&&!image.complete)||!iw||!ih)return null;
        let mapped;
        if(args.length===2)mapped=dest;
        else if(args.length===4)mapped=args;
        else if(args.length===8){
            const sx=iw/w,sy=ih/h;
            mapped=[args[0]*sx,args[1]*sy,args[2]*sx,args[3]*sy,...args.slice(4)];
        }else return null;
        const layout=draft?.layout||nxCommunityCache.get(skinId)?.layout;
        if(!shopCanvas&&layout){const fit=nxCommunityPlacement(mapped,iw,ih,layout);if(fit)return {image,...fit};}
        if(!shopCanvas&&!draft){
            const fit=ALL_WINTER_SKINS.find(s=>s.id===skinId)?.worldFit;
            if(fit)return nxAiHatPair(14,skinId,wearerId,image,nxFitAiHat(mapped,iw,ih,fit));
        }
        if(!shopCanvas&&nxCommunityId(skinId)){
            const turned=nxCommunityWorldTurn(mapped,image.naturalWidth,image.naturalHeight);
            if(turned)return {image,...turned};
        }
        return {image,args:mapped};
    }

    // Change the visible DOM icon, not the native image source or game state.
    // Keeping src intact also keeps the per-player world renderer working.
    const winterUiMarked=new Set();
    const winterUiImageClass='aio-winter-ui-image',winterUiBackgroundClass='aio-winter-ui-background';
    const winterUiSelector='img[src*="hat_14." i],img[srcset*="hat_14." i],[style*="hat_14." i],.aio-winter-ui-image,.aio-winter-ui-background';
    const winterUiPath=source=>typeof source==='string'&&/(?:^|\/)hat_14\.(?:webp|png)(?:[?#][^\s]*)?$/i.test(source.trim());
    function winterUiBackground(el){
        const background=el.style?.backgroundImage||'';
        return [...background.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)].some(m=>winterUiPath(m[2]));
    }
    function winterUiNativeImage(el){
        return el.tagName==='IMG'&&(winterUiPath(el.currentSrc)||winterUiPath(el.getAttribute('src'))||
            (el.getAttribute('srcset')||'').split(',').some(v=>winterUiPath(v.trim().split(/\s+/)[0])));
    }
    function winterUiStyle(skin){
        let style=get('aio-winter-ui-style');
        if(!style){style=document.createElement('style');style.id='aio-winter-ui-style';(document.head||document.documentElement).append(style);}
        if(style.dataset.skin===skin.id)return;
        style.dataset.skin=skin.id;
        // The value is exclusively generated from the bundled, validated catalog.
        const url='url('+JSON.stringify(skin.src)+')';
        style.textContent=skin.id==='original'?'':'.'+winterUiImageClass+'{content:'+url+'!important;object-fit:contain!important}.'+winterUiBackgroundClass+'{background-image:'+url+'!important;background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important}';
    }
    function patchWinterUiElement(el,enabled,forceImage=false,forceBackground=false){
        if(!el||el.nodeType!==1||el.closest('#aio-options'))return;
        const image=enabled&&(forceImage||winterUiNativeImage(el));
        const background=enabled&&!image&&(forceBackground||winterUiBackground(el));
        el.classList.toggle(winterUiImageClass,image);
        el.classList.toggle(winterUiBackgroundClass,background);
        if(image||background)winterUiMarked.add(el);else winterUiMarked.delete(el);
    }
    function patchWinterHatUi(){
        if(!document.documentElement)return;
        const skin=selectedWinterSkin(),enabled=skin.id!=='original';
        winterUiStyle(skin);
        for(const el of winterUiMarked)if(!el.isConnected||!enabled){
            el.classList.remove(winterUiImageClass,winterUiBackgroundClass);winterUiMarked.delete(el);
        }
        if(!enabled)return;
        // Exact asset filenames cover shop, equipped previews and other DOM icons.
        for(const el of document.querySelectorAll(winterUiSelector))patchWinterUiElement(el,true);
        // Some native shops use a separate icon filename or CSS class. Only
        // fall back on the exact named Winter Hat row and a unique icon.
        const shop=get('hat_menu_content');
        if(!shop)return;
        for(const row of shop.querySelectorAll('.menu-item')){
            if(row.querySelector('.header')?.textContent.trim().toLowerCase()!=='winter hat')continue;
            const imgs=[...row.querySelectorAll('img')].filter(el=>!el.closest('button,.hat_action_button,.action'));
            if(imgs.length===1){patchWinterUiElement(imgs[0],true,true);continue;}
            if(imgs.length)continue;
            const backgrounds=[...row.querySelectorAll('[style]')].filter(el=>!el.closest('button,.hat_action_button,.action')&&/^url\(/i.test(el.style.backgroundImage||''));
            if(backgrounds.length===1)patchWinterUiElement(backgrounds[0],true,false,true);
        }
    }
    let winterUiObserver=null,winterUiQueued=false;
    function scheduleWinterHatUi(){
        if(winterUiQueued)return;
        winterUiQueued=true;
        requestAnimationFrame(()=>{winterUiQueued=false;patchWinterHatUi();});
    }
    function observeWinterHatUi(){
        if(winterUiObserver||!document.documentElement)return;
        winterUiObserver=new MutationObserver(records=>{
            if(selectedWinterSkin().id==='original')return;
            for(const m of records){
                const el=m.target.nodeType===1?m.target:m.target.parentElement;
                if(el?.closest('#aio-options,#aio-winter-ui-style'))continue;
                if(el?.closest('#hat-menu')||el?.matches(winterUiSelector)){scheduleWinterHatUi();return;}
                if(m.type==='childList'&&[...m.addedNodes].some(n=>n.nodeType===1&&(n.matches('#hat-menu,'+winterUiSelector)||n.querySelector('#hat-menu,'+winterUiSelector)))){scheduleWinterHatUi();return;}
            }
        });
        winterUiObserver.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src','srcset','style']});
        patchWinterHatUi();
    }

    function paintWinterHatSelection(){
        const section=get('aio-hat-skins');
        if(!section)return;
        const skin=selectedWinterSkin();
        for(const button of section.querySelectorAll('[data-winter-skin]')){
            const selected=button.dataset.winterSkin===skin.id;
            button.classList.toggle('aio-skin-active',selected);
            button.setAttribute('aria-pressed',String(selected));
        }
        setText(section.querySelector('[data-nx-hat-selected="14"]'),'Selected: '+skin.label);
    }

    // Copy the original sprite pixels, not the scaled preview or its card.
    async function hatSkinPng(src){
        if(!src)throw Error('Image unavailable');
        const image=new Image();
        if(!/^data:/i.test(src))image.crossOrigin='anonymous';
        await new Promise((resolve,reject)=>{
            image.onload=resolve;image.onerror=()=>reject(Error('Image unavailable'));
            image.src=src;
        });
        const w=image.naturalWidth,h=image.naturalHeight;
        if(!w||!h||w>4096||h>4096||w*h>4194304)throw Error('Invalid image dimensions');
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
        ctx.drawImage(image,0,0);
        return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG encoding failed')),'image/png'));
    }
    function createHatCopyButton(image,label){
        const button=document.createElement('button');button.type='button';button.className='aio-skin-copy';
        const title='Copy '+label+' image';
        button.title=title;button.setAttribute('aria-label',title);
        const icon='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 3V2.5A1.5 1.5 0 0 0 9.5 1H3a2 2 0 0 0-2 2v6.5A1.5 1.5 0 0 0 2.5 11H3"/></svg>';
        button.innerHTML=icon;
        let copying=false,timer=0;
        for(const type of ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','dblclick'])button.addEventListener(type,e=>e.stopPropagation());
        button.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')e.stopPropagation();});
        button.addEventListener('click',async e=>{
            e.preventDefault();e.stopPropagation();
            if(copying)return;
            copying=true;clearTimeout(timer);
            try{
                if(!navigator.clipboard?.write||typeof ClipboardItem!=='function')throw Error('Image clipboard unavailable');
                const src=image.currentSrc||image.getAttribute('src');
                if(!src)throw Error('Image unavailable');
                // Invoke clipboard.write during the user gesture. The PNG
                // promise resolves after decoding, preserving activation.
                const png=hatSkinPng(src);
                await Promise.all([navigator.clipboard.write([new ClipboardItem({'image/png':png})]),png]);
                button.textContent='✓';button.title='Copied';button.setAttribute('aria-label','Image copied');
            }catch{
                if(nxMobileIsTouch()){try{await nxMobileDownloadPng(image,label);button.textContent='↓';button.title='Save PNG';button.setAttribute('aria-label',button.title);}catch{button.textContent='!';button.title='Could not save image';button.setAttribute('aria-label',button.title);}}else{button.textContent='!';button.title='Could not copy image — check browser clipboard permission';button.setAttribute('aria-label',button.title);}
            }finally{
                copying=false;
                timer=setTimeout(()=>{button.innerHTML=icon;button.title=title;button.setAttribute('aria-label',title);},1600);
            }
        });
        return button;
    }

    // Local chroma removal. Sample only the image perimeter, then remove
    // matching connected background; optionally remove enclosed gaps too.
    // Always work from untouched source pixels, so restore is lossless.
    function nxRemoveSkinBackground(data,w,h,tolerance,holes=false){
        const pixels=w*h;
        if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||pixels>1048576||data.length!==pixels*4)return 0;
        const bins=new Map(),sample=i=>{
            const j=i*4;if(data[j+3]<240)return;
            const r=data[j],g=data[j+1],b=data[j+2],key=(r>>4)*256+(g>>4)*16+(b>>4);
            let v=bins.get(key);if(!v){v={n:0,r:0,g:0,b:0};bins.set(key,v);}
            v.n++;v.r+=r;v.g+=g;v.b+=b;
        };
        for(let x=0;x<w;x++){sample(x);if(h>1)sample((h-1)*w+x);}
        for(let y=1;y<h-1;y++){sample(y*w);if(w>1)sample(y*w+w-1);}
        const total=[...bins.values()].reduce((sum,v)=>sum+v.n,0);
        const palette=[...bins.values()].sort((a,b)=>b.n-a.n).filter(v=>v.n>=Math.max(1,total*.07)).slice(0,4).map(v=>[v.r/v.n,v.g/v.n,v.b/v.n]);
        if(!palette.length)return 0;
        const limit=Math.max(0,Math.min(90,Number(tolerance)||0));
        const matched=new Uint8Array(pixels),seen=new Uint8Array(pixels),queue=new Int32Array(pixels);
        for(let i=0;i<pixels;i++){
            const j=i*4;
            if(data[j+3]<20||palette.some(([r,g,b])=>Math.max(Math.abs(data[j]-r),Math.abs(data[j+1]-g),Math.abs(data[j+2]-b))<=limit))matched[i]=1;
        }
        let head=0,tail=0,removed=0;
        const push=i=>{if(!seen[i]&&matched[i]){seen[i]=1;queue[tail++]=i;}};
        for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}
        for(let y=1;y<h-1;y++){push(y*w);push(y*w+w-1);}
        while(head<tail){
            const i=queue[head++],x=i%w,y=Math.floor(i/w);
            if(x)push(i-1);if(x+1<w)push(i+1);if(y)push(i-w);if(y+1<h)push(i+w);
        }
        for(let i=0;i<pixels;i++)if(seen[i]||(holes&&matched[i])){if(data[i*4+3])removed++;data[i*4+3]=0;}
        return removed;
    }

    // Game hat textures use a left-facing source frame. Normalize only
    // newly exported community artwork; never rotate already published IDs.
    function nxCommunityFacingAngle(facing,rotation=0){
        const angles={left:0,up:-90,right:180,down:90};
        const base=Object.prototype.hasOwnProperty.call(angles,facing)?angles[facing]:0;
        const fine=Number(rotation);
        return (base+(Number.isFinite(fine)?Math.max(-180,Math.min(180,fine)):0))*Math.PI/180;
    }
    function nxSkinFavoriteKey(hat,id){return String(hat)+':'+id;}
    function nxSkinFavorites(){
        const raw=cfg.hatSkinFavorites;
        return Array.isArray(raw)?[...new Set(raw.filter(v=>typeof v==='string'&&v.length<=160))].slice(0,512):[];
    }
    function nxSkinIsFavorite(hat,id){return nxSkinFavorites().includes(nxSkinFavoriteKey(hat,id));}
    function nxSkinToggleFavorite(hat,id){
        const key=nxSkinFavoriteKey(hat,id),next=nxSkinFavorites(),i=next.indexOf(key);
        if(i>=0)next.splice(i,1);
        else{next.push(key);if(next.length>512)next.shift();}
        cfg.hatSkinFavorites=next;save();return i<0;
    }
    function nxSkinSort(items,hat){
        const favorites=new Set(nxSkinFavorites());
        return items.slice().sort((a,b)=>Number(favorites.has(nxSkinFavoriteKey(hat,b.id)))-Number(favorites.has(nxSkinFavoriteKey(hat,a.id))));
    }
    function nxSkinFilter(items,source){
        // Authorship is independent of whether the texture is hosted in Community.
        return items.filter(x=>{
            const playerMade=x.authorSource==='players'||!!x.community;
            return source==='ai'?!playerMade&&x.id!=='original':source==='players'?playerMade:true;
        });
    }
    function nxSkinStar(hat,id,label,changed){
        const star=document.createElement('button');star.type='button';star.className='nx-skin-star';
        const paint=()=>{const on=nxSkinIsFavorite(hat,id);star.textContent=on?'★':'☆';star.title=(on?'Remove favorite: ':'Favorite: ')+label;star.setAttribute('aria-label',star.title);star.setAttribute('aria-pressed',String(on));};
        paint();star.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();nxSkinToggleFavorite(hat,id);paint();changed();});return star;
    }
    function nxOthersSkinButton(hat,skin,changed){
        const b=document.createElement('button');b.type='button';b.className='aio-skin-copy nx-others-skin';
        const selected=nxOthersSkinChoice(hat),on=skin.id==='original'?!selected:selected===skin.id;
        b.innerHTML='<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="6" cy="5" r="2.3"/><path d="M1 13v-1a5 5 0 0 1 10 0v1M11 3a2.3 2.3 0 0 1 0 4.5M12 9a4 4 0 0 1 3 4"/></svg>';
        b.title=skin.id==='original'?'Restore other players: original':(on?'Remove from non-NEXUS players: ':'Apply to non-NEXUS players: ')+skin.label;
        b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(on));
        b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(nxSetOthersSkin(hat,skin.id))changed();});
        return b;
    }
    function createCommunityHatStore(onChange){
        const panel=document.createElement('div');panel.className='aio-community-store';panel.hidden=true;
        const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
        const button=text=>{const b=make('button','aio-skin-tab',text);b.type='button';return b;};
        const heading=make('h3','aio-skin-heading','Community skins');
        const filter=make('select','aio-community-input');
        for(const [id,name] of NX_HAT_FAMILIES){const option=make('option','',name);option.value=id;filter.append(option);}
        const reload=button('Refresh'),openUpload=button('Publish skin');
        const toolbar=make('div','aio-community-toolbar');toolbar.append(reload,openUpload);
        const status=make('div','aio-hat-selected'),catalog=make('div','aio-community-catalog');
        const collapsed=new Set();let observer=null;
        let entries=[],loaded=false,request=0,opened=false,accountsAvailable=null,onlyMine=false,accountBusy=false,accountAction='';
        const accountPanel=make('div','aio-community-editor'),accountTitle=make('h3','aio-skin-heading','Community account');
        const accountStatus=make('div','aio-hat-selected'),authForm=make('div','aio-community-controls');
        const accountFeedback=make('div','aio-hat-selected');
        accountFeedback.setAttribute('role','status');accountFeedback.setAttribute('aria-live','polite');
        accountFeedback.style.cssText='font:700 14px/1.45 system-ui;overflow-wrap:anywhere;white-space:normal;min-height:1.45em;';
        authForm.style.gridTemplateColumns='minmax(0,1fr)';
        function accountMessage(message,kind='info'){
            accountFeedback.textContent=message;
            accountFeedback.style.color=kind==='error'?'#ffabab':kind==='success'?'#a7e6a3':'#e8eef0';
        }
        const username=make('input','aio-community-input'),password=make('input','aio-community-input');
        username.type='text';username.placeholder='Username';username.autocomplete='username';username.maxLength=24;
        password.type='password';password.placeholder='Password';password.autocomplete='current-password';
        username.setAttribute('aria-label','Community username');password.setAttribute('aria-label','Community password');
        const warning=make('p','','WARNING: IF YOU LOSE YOUR PASSWORD, YOUR ACCOUNT CANNOT BE RECOVERED. EVEN THE NEXUS CREATOR CANNOT RECOVER YOUR PASSWORD.');
        warning.style.cssText='font:bold 20px/1.35 system-ui;color:#ff9999;border:2px solid #e07777;padding:12px;overflow-wrap:anywhere;';
        const ack=make('input','');ack.type='checkbox';
        const ackRow=make('label','aio-community-slider');ackRow.append(ack,make('span','','I understand that password recovery is impossible.'));
        const share=make('input','');share.type='checkbox';
        const shareRow=make('label','aio-community-slider');shareRow.append(share,make('span','','Share my Community username and ID with NEXUS Peers in matches (optional).'));
        const privacy=make('p','aio-hat-selected','No email or phone. Skin authorship is public. Match identity is shared only if you enable this option and have consented to NEXUS Peers. Use a unique password.');
        const login=button('Sign in'),register=button('Create account'),logout=button('Sign out'),mine=button('My Published Skins');
        const change=button('Change password'),changeForm=make('div','aio-community-controls');
        changeForm.hidden=true;changeForm.style.gridTemplateColumns='minmax(0,1fr)';
        const passwordField=(label,autocomplete)=>{
            const field=make('input','aio-community-input');
            field.type='password';field.placeholder=label;field.autocomplete=autocomplete;field.setAttribute('aria-label',label);
            return field;
        };
        const currentPassword=passwordField('Current password','current-password'),newPassword=passwordField('New password','new-password'),repeatPassword=passwordField('Confirm new password','new-password');
        const changeSave=button('Save new password'),changeCancel=button('Cancel');
        const changeButtons=make('div','aio-community-toolbar');changeButtons.append(changeSave,changeCancel);
        changeForm.append(currentPassword,newPassword,repeatPassword,make('p','aio-hat-selected','Use a strong, unique password. If you forget it, nobody can recover your account.'),changeButtons);
        function closePasswordForm(){changeForm.hidden=true;currentPassword.value=newPassword.value=repeatPassword.value='';}
        const authButtons=make('div','aio-community-toolbar');authButtons.append(login,register,logout,mine,change);
        authForm.append(username,password,warning,ackRow,privacy);
        accountPanel.append(accountTitle,accountStatus,authForm,shareRow,authButtons,changeForm,accountFeedback);
        function accountPaint(){
            const a=nxAccountSession?.account;
            if(!a){onlyMine=false;closePasswordForm();}
            change.hidden=!a;change.disabled=changeSave.disabled=changeCancel.disabled=accountBusy;
            changeSave.textContent=accountBusy&&accountAction==='password'?'Changing password…':'Save new password';
            for(const field of [currentPassword,newPassword,repeatPassword])field.disabled=accountBusy;
            authForm.hidden=!!a;login.hidden=register.hidden=!!a;logout.hidden=mine.hidden=!a;
            // The account endpoint is independent of the catalog download.
            // Always allow an explicit attempt, even before its capability
            // flag arrives, so network/deployment errors cannot be silent.
            login.disabled=register.disabled=logout.disabled=accountBusy;
            login.textContent=accountBusy&&accountAction==='login'?'Signing in…':'Sign in';
            register.textContent=accountBusy&&accountAction==='register'?'Creating account…':'Create account';
            logout.textContent=accountBusy&&accountAction==='logout'?'Signing out…':'Sign out';
            share.checked=nxAccountSession?.share===true||!a&&share.checked;share.disabled=accountBusy;
            mine.setAttribute('aria-pressed',String(onlyMine));mine.textContent=onlyMine?'All Public Skins':'My Published Skins';
            accountStatus.textContent=a?'Signed in as '+a.name+(a.suspended?' · Publishing suspended':''):
                accountsAvailable===false?'Account service not confirmed. You can still try creating an account or signing in.':
                accountsAvailable===null?'Checking the account service… You can sign in or create an account.':
                'Sign in or create an account to publish. Browsing and installing skins are free.';
        }
        async function auth(action){
            if(accountBusy)return;
            if(!nxAccountName(username.value.trim())){accountMessage('Enter a valid username (3–24 letters, numbers, dots, underscores or hyphens).','error');username.focus();return;}
            if(!nxAccountPassword(password.value)){accountMessage('Enter a non-empty password (technical maximum: 4096 characters).','error');password.focus();return;}
            if(action==='register'&&!ack.checked){accountMessage('Tick the checkbox under the password warning first.','error');ack.focus();return;}
            const name=username.value.trim(),pass=password.value,link=share.checked;
            accountBusy=true;accountAction=action;accountPaint();
            accountMessage(action==='register'?'Creating account…':'Signing in…');
            let a;
            try{a=await nxAccountAuthenticate(action,name,pass,ack.checked,link);}
            catch(e){accountMessage(nxAccountErrorMessage(e),'error');}
            finally{accountBusy=false;accountAction='';}
            if(a){
                accountsAvailable=true;username.value='';password.value='';ack.checked=false;onlyMine=false;
                accountMessage((action==='register'?'Account created successfully. ':'')+'Signed in as '+a.name+'.','success');
                accountPaint();render();
            }else accountPaint();
        }
        login.addEventListener('click',()=>{void auth('login');});register.addEventListener('click',()=>{void auth('register');});
        for(const input of [username,password])input.addEventListener('keydown',e=>{
            if(e.key==='Enter'){e.preventDefault();e.stopPropagation();void auth('login');}
        });
        share.addEventListener('change',()=>{if(nxAccountSession)nxAccountSet({...nxAccountSession,share:share.checked});});
        logout.addEventListener('click',async()=>{
            if(accountBusy||!nxAccountSession)return;
            accountBusy=true;accountAction='logout';accountPaint();const token=nxAccountSession.token;
            accountMessage('Signing out…');
            try{await nxAccountRequest('logout',{},token);}
            catch(e){if(e.status!==401){accountMessage(nxAccountErrorMessage(e),'error');return;}}
            finally{accountBusy=false;accountAction='';accountPaint();}
            if(nxAccountSession?.token===token)nxAccountSet(null);
            share.checked=false;onlyMine=false;accountPaint();render();accountMessage('Signed out','success');
        });
        change.addEventListener('click',()=>{
            if(accountBusy||!nxAccountSession)return;
            if(changeForm.hidden){changeForm.hidden=false;accountMessage('Enter your current and new passwords.');currentPassword.focus();}
            else{closePasswordForm();accountMessage('');}
        });
        changeCancel.addEventListener('click',()=>{if(!accountBusy){closePasswordForm();accountMessage('');}});
        async function savePassword(){
            if(accountBusy||!nxAccountSession||changeForm.hidden)return;
            if(!nxAccountPassword(currentPassword.value)){accountMessage('Enter your current password.','error');currentPassword.focus();return;}
            if(!nxAccountPassword(newPassword.value)){accountMessage('Enter a non-empty new password (technical maximum: 4096 characters).','error');newPassword.focus();return;}
            if(newPassword.value!==repeatPassword.value){accountMessage('New passwords do not match.','error');repeatPassword.focus();return;}
            if(currentPassword.value===newPassword.value){accountMessage('Choose a different new password.','error');newPassword.focus();return;}
            accountBusy=true;accountAction='password';accountPaint();accountMessage('Changing password…');
            try{
                await nxAccountChangePassword(currentPassword.value,newPassword.value);
                closePasswordForm();accountMessage('Password changed successfully. Previous sessions revoked.','success');
            }catch(e){accountMessage(nxAccountErrorMessage(e),'error');}
            finally{accountBusy=false;accountAction='';accountPaint();}
        }
        changeSave.addEventListener('click',()=>{void savePassword();});
        for(const field of [currentPassword,newPassword,repeatPassword])field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();void savePassword();}});
        mine.addEventListener('click',()=>{onlyMine=!onlyMine;accountPaint();render();});
        const blockPanel=make('div','aio-community-editor'),blockTitle=make('h3','aio-skin-heading','Blocked Users'),blockList=make('div','aio-community-controls'),matchList=make('div','aio-community-controls'),refreshPlayers=button('Refresh players in match');
        blockPanel.append(blockTitle,make('p','aio-hat-selected','Blocks are saved on this browser. Blocked accounts use Original or your chosen skin. Their public uploads are hidden. Anonymous peers cannot be reliably identified.'),blockList,refreshPlayers,matchList);
        function blockPaint(){
            blockList.replaceChildren();matchList.replaceChildren();
            if(!nxBlockedUsers.size)blockList.append(make('p','aio-hat-selected','No blocked users'));
            for(const b of nxBlockedUsers.values()){
                const row=make('div','aio-community-controls'),top=make('div','aio-community-toolbar');
                const unblock=button('Unblock'),hat=make('select','aio-community-input'),skin=make('select','aio-community-input');
                for(const [id,title] of NX_HAT_FAMILIES){const opt=make('option','',title);opt.value=id;hat.append(opt);}
                const choices=()=>{skin.replaceChildren();const h=Number(hat.value);for(const item of nxBlockChoices(h)){const opt=make('option','',item.label);opt.value=item.id;skin.append(opt);}skin.value=b.skins[h]||'original';if(!skin.value)skin.value='original';};
                hat.addEventListener('change',choices);skin.addEventListener('change',()=>{nxBlockSetSkin(b.id,Number(hat.value),skin.value);});choices();
                unblock.addEventListener('click',()=>{nxBlockRemove(b.id);render();onChange();});
                top.append(make('span','',b.name),unblock);row.append(top,hat,skin);blockList.append(row);
            }
            const now=performance.now(),seen=new Set();
            for(const p of nexusPeers.values()){
                if(!nxAccountId(p.accountId)||!nxAccountName(p.accountName)||now-p.at>3500||seen.has(p.accountId)||p.accountId===nxAccountSession?.account.id)continue;
                seen.add(p.accountId);
                const row=make('div','aio-community-toolbar'),b=button(nxBlockedUsers.has(p.accountId)?'Unblock':'Block User');
                b.addEventListener('click',()=>{try{if(nxBlockedUsers.has(p.accountId))nxBlockRemove(p.accountId);else nxBlockUser(p.accountId,p.accountName);render();onChange();}catch(e){status.textContent=e.message;}});
                row.append(make('span','',p.accountName),b);matchList.append(row);
            }
            if(!seen.size)matchList.append(make('p','aio-hat-selected','No identified Community accounts in the current match'));
        }
        refreshPlayers.addEventListener('click',blockPaint);
        // Same server-authorized moderation boundary as Delete from store.
        // No operator credential or password hash is exposed to the UI.
        const modPanel=make('div','aio-community-editor'),modName=make('input','aio-community-input'),modStatus=make('div','aio-hat-selected'),modButtons=make('div','aio-community-toolbar');
        modName.placeholder='Community username';modName.maxLength=24;modName.setAttribute('aria-label','Account to moderate');
        modPanel.append(make('h3','aio-skin-heading','Community moderation · Creator'),modName,modButtons,modStatus);
        let modBusy=false;
        async function moderate(action,name=modName.value.trim()){
            if(modBusy||!secretAuthorized||!secretToken())return;
            if(!nxAccountName(name)){modStatus.textContent='Enter a valid Community username';return;}
            if(['delete-all','ban','suspend'].includes(action)&&!window.confirm((action==='delete-all'?'Permanently delete all skins by ':action+' account ')+name+'?'))return;
            modBusy=true;modStatus.textContent='Working…';
            try{
                const result=await nxCommunityFetch(nxAccountBase+'/secret/skin-users',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:secretToken(),action,name})});
                const a=nxAccountPublic(result.account);if(!result.ok||!a)throw Error('Moderation failed');
                if(Array.isArray(result.deleted))for(const id of result.deleted)if(nxCommunityId(id))nxCommunityForget(id);
                modName.value=a.name;modStatus.textContent=a.name+' · '+(a.banned?'Banned':a.suspended?'Publishing suspended':'Active')+' · '+Number(result.count||0)+' skins'+(action==='delete-all'?' · All publications deleted':'');
                if(action==='delete-all'){onChange();await refresh();}
            }catch(e){if(e.status===401)void secretValidate();modStatus.textContent=e.message;}finally{modBusy=false;}
        }
        for(const [action,label] of [['lookup','Find User'],['delete-all','Delete all skins'],['suspend','Suspend publishing'],['ban','Ban account'],['restore','Unban / restore']]){
            const b=button(label);b.addEventListener('click',()=>moderate(action));modButtons.append(b);
        }
        function modPaint(){modPanel.hidden=!secretAuthorized||!secretToken();}
        const editor=make('div','aio-community-editor');editor.hidden=true;
        const name=make('input','aio-community-input');name.type='text';name.placeholder='Skin name';name.maxLength=32;
        const file=make('input','aio-community-input');file.type='file';file.accept=nxMobileIsTouch()?'image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg':'image/png,image/webp';
        const preview=make('canvas','aio-community-preview');preview.width=176;preview.height=176;preview.style.width='176px';preview.style.height='176px';
        const output=document.createElement('canvas');output.width=128;output.height=128;
        let inputImage=null,sourceImage=null,loading=0,backgroundRemoved=false,publishing=false,artBounds=null,lastBoundsImage=null,testing=false,copyLayout=null,copyMode=false;
        const processed=document.createElement('canvas');
        const backgroundTools=make('div','aio-community-toolbar');
        const removeBg=button('Remove background'),restoreBg=button('Restore background');
        const holesLabel=make('label','aio-community-slider'),holesCheck=make('input','');holesCheck.type='checkbox';
        holesLabel.append(make('span','','Include holes'),holesCheck);
        const toleranceLabel=make('label','aio-community-slider'),tolerance=make('input','');
        tolerance.type='range';tolerance.min=0;tolerance.max=90;tolerance.value=22;
        toleranceLabel.append(make('span','','Tolerance'),tolerance);
        backgroundTools.append(removeBg,restoreBg,holesLabel,toleranceLabel);
        function updateBackgroundButtons(){
            removeBg.disabled=!sourceImage||publishing;restoreBg.disabled=!sourceImage||!backgroundRemoved||publishing;
        }
        function removeBackground(){
            if(!sourceImage||publishing)return;
            const w=sourceImage.naturalWidth,h=sourceImage.naturalHeight,k=Math.min(1,768/Math.max(w,h));
            processed.width=Math.max(1,Math.round(w*k));processed.height=Math.max(1,Math.round(h*k));
            const ctx=processed.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,processed.width,processed.height);
            ctx.drawImage(sourceImage,0,0,processed.width,processed.height);
            const image=ctx.getImageData(0,0,processed.width,processed.height);
            const count=nxRemoveSkinBackground(image.data,image.width,image.height,Number(tolerance.value),holesCheck.checked);
            ctx.putImageData(image,0,0);backgroundRemoved=true;inputImage=processed;lastBoundsImage=null;
            status.textContent=count?'':'No matching background found';draw();
        }
        removeBg.addEventListener('click',removeBackground);
        restoreBg.addEventListener('click',()=>{if(!sourceImage||publishing)return;inputImage=sourceImage;backgroundRemoved=false;status.textContent='';draw();});
        tolerance.addEventListener('input',()=>{if(backgroundRemoved)removeBackground();});
        holesCheck.addEventListener('change',()=>{if(backgroundRemoved)removeBackground();});
        const controls=make('div','aio-community-controls');
        const slider=(label,min,max,value)=>{
            const row=make('label','aio-community-slider'),text=make('span','',label),input=make('input','');input.type='range';input.min=min;input.max=max;input.value=value;
            row.append(text,input);controls.append(row);input.addEventListener('input',draw);return input;
        };
        const scale=slider('Size in game (%)',25,250,100),offsetX=slider('Front / back',-80,80,0),offsetY=slider('Side to side',-80,80,0),rotation=slider('Fine rotation',-180,180,0);
        const facingRow=make('label','aio-community-slider'),facing=make('select','aio-community-input');
        for(const [value,label] of [['up','Up'],['right','Right'],['down','Down'],['left','Left']]){
            const opt=make('option','',label);opt.value=value;facing.append(opt);
        }
        facing.value='up';facingRow.append(make('span','','Image currently faces'),facing);facing.addEventListener('change',draw);
        const flipRow=make('label','aio-community-slider'),flip=make('input','');flip.type='checkbox';
        flipRow.append(make('span','','Mirror artwork'),flip);flip.addEventListener('change',draw);
        controls.prepend(facingRow,flipRow);
        const previewAngle=slider('Preview aim (not saved)',-180,180,0);
        const reverseRow=make('label','aio-community-slider'),reverse=make('input','');reverse.type='checkbox';reverseRow.append(make('span','','Reverse in game (180°)'),reverse);reverse.addEventListener('change',draw);controls.append(reverseRow);
        const guide=make('div','aio-hat-selected','The full image is preserved. Adjust size and position independently. The arrow shows the front; use Test in game to check the exact fit before publishing.');
        const reset=button('Reset alignment'),test=button('Test in game'),fitInfo=make('div','aio-hat-selected');
        const editorLayout=()=>({v:2,size:Number(scale.value),x:Number(offsetX.value),y:Number(offsetY.value),reverse:reverse.checked});
        function stopTest(){testing=false;if(nxCommunityDraft?.image===output)nxCommunityDraft=null;test.textContent='Test in game';}
        test.addEventListener('click',()=>{
            if(testing){stopTest();return;}
            if(!inputImage)return;
            const hat=Number(filter.value),actual=ownPosition?.hat;
            if(!alive||nxVisualHat(actual)!==hat){status.textContent='Equip the selected native hat in a match first.';return;}
            testing=true;test.textContent='Stop live test';draw();status.textContent='Local test only. Reopen Community skins to adjust or publish.';
            if(visible(get('pop-settings')))toggleSettings();
        });
        function resetAlignment(direction='up'){
            facing.value=direction;flip.checked=false;scale.value=100;offsetX.value=0;offsetY.value=0;rotation.value=0;previewAngle.value=0;reverse.checked=false;draw();
        }
        reset.addEventListener('click',()=>resetAlignment());
        const publish=button('Publish publicly'),cancel=button('Cancel');
        const notice=make('div','aio-hat-selected','Public upload · use an image you have permission to share.');
        const editButtons=make('div','aio-community-toolbar');editButtons.append(publish,cancel);
        const categoryRow=make('label','aio-community-slider');categoryRow.append(make('span','','Hat category'),filter);
        editor.append(categoryRow,name,file,backgroundTools,guide,preview,fitInfo,controls,reset,test,notice,editButtons);
        function draw(){
            const ctx=output.getContext('2d');ctx.clearRect(0,0,128,128);
            const layout=editorLayout();
            if(inputImage){
                if(lastBoundsImage!==inputImage){
                    lastBoundsImage=inputImage;
                    try{artBounds=nxCommunityArtworkBounds(inputImage);}catch{artBounds=null;}
                }
                const w=inputImage.naturalWidth||inputImage.width,h=inputImage.naturalHeight||inputImage.height;
                // Keep all nontransparent artwork in the file. Position and
                // size are now world metadata, not destructive pixel edits.
                const a=copyMode?{x:0,y:0,w,h}:artBounds||{x:0,y:0,w,h};
                const angle=nxCommunityFacingAngle(facing.value,rotation.value),k=(copyMode?128/124:1)*nxCommunityArtFit(a.w,a.h,angle);
                ctx.save();ctx.translate(64,64);ctx.rotate(angle);ctx.scale(1,flip.checked?-1:1);
                ctx.drawImage(inputImage,a.x,a.y,a.w,a.h,-a.w*k/2,-a.h*k/2,a.w*k,a.h*k);ctx.restore();
            }
            // Match the native hat's measured footprint when available.
            // Body diameter is a guide; live testing is the exact renderer.
            const measured=nxCommunityFitSamples.get(Number(filter.value)),sample=measured?.life===creatorLife?measured:null,base=sample?sample.base:110;
            const size=base*layout.size/100,x=layout.x*base/128,y=layout.y*base/128;
            const zoom=Math.min(1.35,76/Math.max(58,Math.abs(x)+size/2,Math.abs(y)+size/2));
            const p=preview.getContext('2d');p.clearRect(0,0,176,176);
            p.fillStyle='#77905a';p.fillRect(0,0,176,176);
            p.save();p.translate(88,88);p.rotate(Number(previewAngle.value)*Math.PI/180);p.scale(zoom,zoom);
            p.strokeStyle='#303638';p.lineWidth=3;p.fillStyle='#8baec8';
            // Fallback only when a live body sprite has not been identified.
            if(!sample?.body){p.beginPath();p.arc(0,0,35,0,Math.PI*2);p.fill();p.stroke();}
            p.fillStyle='#ac8055';p.fillRect(-65,23,48,8);p.strokeRect(-65,23,48,8);
            p.fillStyle='#aeb8bf';p.fillRect(-73,12,16,30);p.strokeRect(-73,12,16,30);
            p.fillStyle='#8baec8';
            for(const hy of [-25,25]){p.beginPath();p.arc(-28,hy,9,0,Math.PI*2);p.fill();p.stroke();}
            if(sample?.body){p.save();p.transform(...sample.body.matrix);p.drawImage(sample.body.image,...sample.body.args);p.restore();}
            p.save();p.translate(layout.reverse?-x:x,layout.reverse?-y:y);
            if(layout.reverse)p.rotate(Math.PI);
            p.drawImage(output,-size/2,-size/2,size,size);p.restore();
            p.fillStyle='#fff';p.strokeStyle='#303638';p.lineWidth=2;
            p.beginPath();p.moveTo(-54,0);p.lineTo(-45,-6);p.lineTo(-45,6);p.closePath();p.fill();p.stroke();
            p.restore();
            fitInfo.textContent='Size '+layout.size+'% · '+(sample?.body?'Live player body and hat measured':sample?'Hat measured; body estimated — equip the hat and return to editor':'Estimated preview — equip the hat in game first');
            if(testing&&inputImage)nxCommunityDraft={hat:Number(filter.value),image:output,layout};
            test.disabled=!inputImage||publishing;publish.disabled=!inputImage||publishing;updateBackgroundButtons();
        }
        draw();
        file.addEventListener('change',()=>{
            stopTest();copyMode=false;copyLayout=null;lastBoundsImage=null;
            const token=++loading,blob=file.files?.[0];inputImage=null;sourceImage=null;backgroundRemoved=false;draw();
            if(!blob)return;
            const mobile=nxMobileIsTouch(), allowed=mobile?['image/png','image/webp','image/jpeg']:['image/png','image/webp'];
            if((!allowed.includes(blob.type)&&!(mobile&&!blob.type&&/\.(?:png|webp|jpe?g)$/i.test(blob.name)))||blob.size>(mobile?12582912:2097152)){status.textContent=mobile?'Use PNG, WEBP or JPEG up to 12 MB':'Use PNG or WEBP up to 2 MB';return;}
            const img=new Image(),url=URL.createObjectURL(blob);
            img.onload=()=>{URL.revokeObjectURL(url);if(token!==loading)return;const ready=im=>{sourceImage=inputImage=im;status.textContent='';resetAlignment('up');};if(mobile){nxMobileLoadArtwork(img,token,t=>t===loading,ready,msg=>{status.textContent=msg;});return;}if(img.naturalWidth>2048||img.naturalHeight>2048){status.textContent='Maximum input size: 2048px';return;}ready(img);};
            img.onerror=()=>{URL.revokeObjectURL(url);if(token===loading)status.textContent='Could not open image';};img.src=url;
        });
        function render(){
            observer?.disconnect();catalog.replaceChildren();accountPaint();blockPaint();modPaint();
            const pending=new Map(),fallback=[];
            const loadImage=async(img,meta)=>{if(!img.isConnected)return;const record=await nxCommunityLoad(meta.id);if(img.isConnected&&record?.hat===meta.hat)img.src=record.src;};
            observer=typeof IntersectionObserver==='function'?new IntersectionObserver(changes=>{for(const change of changes){if(!change.isIntersecting)continue;const img=change.target,meta=pending.get(img);observer?.unobserve(img);pending.delete(img);if(meta)void loadImage(img,meta);}}):null;
            for(const [hat,category] of NX_HAT_FAMILIES){
                const items=nxSkinSort(entries.filter(x=>x.hat===hat&&!nxBlockedUsers.has(x.ownerId)&&(!onlyMine||x.ownerId===nxAccountSession?.account.id)),hat);
                const group=make('div','aio-community-category'),header=button(''),grid=make('div','aio-skin-grid');
                header.classList.add('aio-community-category-toggle');
                const paint=()=>{const closed=collapsed.has(hat);grid.hidden=closed;header.textContent=(closed?'▸ ':'▾ ')+category+' ('+items.length+')';header.setAttribute('aria-expanded',String(!closed));};
                header.addEventListener('click',()=>{if(collapsed.has(hat))collapsed.delete(hat);else collapsed.add(hat);paint();});
                paint();group.append(header,grid);catalog.append(group);
                for(const meta of items){
                const tile=make('div','aio-community-tile'),img=make('img','');img.alt=meta.label;img.draggable=false;
                const label=make('span','',meta.label),toggle=button(nxCommunityInstalled(meta.id,meta.hat)?'Remove':'Add');
                toggle.addEventListener('click',async()=>{
                    try{
                        const add=!nxCommunityInstalled(meta.id,meta.hat);
                        if(add&&!await nxCommunityLoad(meta.id))throw Error('Skin unavailable');
                        nxCommunitySetOwned(meta,add);onChange();render();
                    }catch(e){status.textContent=e.message;}
                });
                const edit=button('Edit copy');
                edit.addEventListener('click',async()=>{
                    if(publishing)return;
                    const record=await nxCommunityLoad(meta.id);
                    if(!record||record.hat!==meta.hat){status.textContent='Skin unavailable';return;}
                    const token=++loading,copy=new Image();
                    copy.onload=()=>{
                        if(token!==loading||publishing)return;
                        stopTest();copyMode=true;copyLayout=record.layout;lastBoundsImage=null;
                        sourceImage=inputImage=copy;backgroundRemoved=false;file.value='';
                        name.value=meta.label;filter.value=String(meta.hat);editor.hidden=false;
                        resetAlignment('left');if(copyLayout){scale.value=copyLayout.size;offsetX.value=copyLayout.x;offsetY.value=copyLayout.y;reverse.checked=copyLayout.reverse;draw();}
                        status.textContent='Adjust size and direction, test in game, then publish a new copy.';
                        editor.scrollIntoView({block:'nearest'});
                    };
                    copy.onerror=()=>{if(token===loading)status.textContent='Could not open skin';};
                    copy.src=record.src;
                });
                const star=nxSkinStar(meta.hat,meta.id,meta.label,()=>{onChange();render();});
                tile.append(star,img,label,toggle,edit,make('span','aio-hat-selected',meta.ownerName?'By '+meta.ownerName:'Legacy · author unknown'));
                if(meta.ownerId&&meta.ownerId!==nxAccountSession?.account.id){
                    const b=button('Block User');b.addEventListener('click',()=>{try{nxBlockUser(meta.ownerId,meta.ownerName);render();onChange();}catch(e){status.textContent=e.message;}});tile.append(b);
                }
                if(meta.ownerId&&meta.ownerId===nxAccountSession?.account.id){
                    const ownDelete=button('Delete my skin');ownDelete.addEventListener('click',async()=>{
                        if(!nxAccountSession||!window.confirm('Permanently delete your skin "'+meta.label+'"?'))return;
                        ownDelete.disabled=true;
                        try{
                            const result=await nxAccountRequest('remove',{id:meta.id},nxAccountSession.token);
                            if(!result.ok)throw Error('Could not delete skin');
                            nxCommunityForget(meta.id);entries=entries.filter(x=>x.id!==meta.id);onChange();render();await refresh();status.textContent='Your skin was deleted';
                        }catch(e){status.textContent=e.message;render();}finally{ownDelete.disabled=false;}
                    });tile.append(ownDelete);
                }
                if(secretAuthorized&&secretToken()){
                    if(meta.ownerName){const manage=button('Moderate author');manage.addEventListener('click',()=>{modName.value=meta.ownerName;void moderate('lookup',meta.ownerName);modPanel.scrollIntoView({block:'nearest'});});tile.append(manage);}
                    const del=button('Delete from store');
                    del.style.cssText='color:#f0a3a3;border-color:#95666b';
                    del.title='Permanently remove this public skin for everyone';
                    del.addEventListener('click',async()=>{
                        const token=secretToken();
                        if(!secretAuthorized||!/^[a-f0-9]{64}$/.test(token)){status.textContent='Unlock Secret first';return;}
                        if(!window.confirm('Delete "'+meta.label+'" from the public store for everyone?'))return;
                        del.disabled=true;status.textContent='Deleting…';
                        try{
                            const result=await secretRequest('skin-remove',{token,id:meta.id});
                            if(!result.ok){
                                if(result.status===401){void secretValidate();throw Error('Secret session expired');}
                                if(result.status===404||result.status===405)throw Error('Relay update required');
                                throw Error('Could not delete skin');
                            }
                            nxCommunityForget(meta.id);
                            entries=entries.filter(x=>x.id!==meta.id);
                            onChange();render();await refresh();status.textContent='Skin deleted from store';
                        }catch(e){status.textContent=e.message;}finally{del.disabled=false;}
                    });
                    tile.append(del);
                }
                grid.append(tile);
                if(observer){pending.set(img,meta);observer.observe(img);}else fallback.push([img,meta]);
                }
                if(loaded&&!items.length)grid.append(make('span','aio-hat-selected','No community skins yet'));
            }
            if(!observer)void (async()=>{for(const [img,meta] of fallback)await loadImage(img,meta);})();
        }
        async function refresh(){
            const token=++request;status.textContent='Loading…';
            try{
                const base=await nxCommunityBase(),result=await nxCommunityFetch(base+'/skins');
                if(result?.version!==1||!Array.isArray(result.skins)||result.skins.length>200)throw Error('Community store unavailable');
                if(token!==request)return;
                entries=result.skins.map(nxCommunityMeta).filter(Boolean);loaded=true;
                // A successful explicit account request is stronger evidence
                // than a catalog response from a possibly older relay.
                if(result.accounts===1)accountsAvailable=true;else if(!nxAccountSession)accountsAvailable=false;
                status.textContent='';render();
                if(accountsAvailable&&nxAccountSession&&!accountBusy){try{await nxAccountCheck();}catch(e){if(token===request&&!accountBusy)accountMessage(nxAccountErrorMessage(e),'error');}if(token===request)render();}
            }catch(e){if(token===request){status.textContent=e.message;if(accountsAvailable!==true)accountsAvailable=false;accountPaint();}}
        }
        filter.addEventListener('change',()=>{stopTest();draw();});
        reload.addEventListener('click',refresh);
        openUpload.addEventListener('click',()=>{
            // Browsing, editing and local preview do not require an account.
            // Only the explicit public publication is authenticated.
            editor.hidden=!editor.hidden;if(!editor.hidden){draw();if(!nxAccountSession)status.textContent='Sign in before publishing; local preview is free.';}
        });
        cancel.addEventListener('click',()=>{stopTest();editor.hidden=true;});
        publish.addEventListener('click',async()=>{
            if(publish.disabled||!inputImage)return;
            const session=nxAccountSession;
            if(!accountsAvailable||!session||session.account.suspended){status.textContent='Sign in with an active Community account to publish.';accountPanel.scrollIntoView({block:'nearest'});return;}
            const label=nxCommunityUploadName(name.value),hat=Number(filter.value);
            if(!nxCommunityHat(hat)){status.textContent='Choose a valid hat category';return;}
            if(!label){status.textContent='Enter a skin name of 1–32 characters without invisible control characters';return;}
            draw();
            const rgba=output.getContext('2d').getImageData(0,0,128,128).data;
            let transparent=0,visible=0;for(let i=3;i<rgba.length;i+=4){if(rgba[i]<20)transparent++;if(rgba[i]>100)visible++;}
            if(transparent<164||visible<164){status.textContent='Use a transparent image with a visible hat';return;}
            const layout=editorLayout();
            publishing=true;publish.disabled=true;updateBackgroundButtons();status.textContent='Preparing PNG…';
            try{
                const png=await nxCommunityEncodeUpload(rgba,layout);
                status.textContent='Publishing…';
                if(nxAccountSession?.token!==session.token)throw Error('Account changed; retry');
                const result=await nxCommunityFetch(nxAccountBase+'/skins',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:JSON.stringify({label,hat,png})});
                const meta=nxCommunityMeta(result);if(!meta||meta.hat!==hat||meta.ownerId!==session.account.id)throw Error('Invalid publication');
                nxCommunityCacheRecord(meta,png);stopTest();editor.hidden=true;await refresh();status.textContent='Published';
            }catch(e){if(e.status===401&&nxAccountSession?.token===session.token){nxAccountSet(null);render();}status.textContent=e.message==='Use a 128px PNG and a valid hat name'?'Server rejected the normalized 128 × 128 PNG or name. Try another name; if it persists, report the error to the NEXUS owner.':e.message;}finally{publishing=false;publish.disabled=!inputImage;updateBackgroundButtons();}
        });
        panel.append(heading,accountPanel,blockPanel,modPanel,toolbar,editor,status,catalog);
        panel.open=()=>{panel.hidden=false;if(!opened||accountsAvailable!==true){opened=true;render();void refresh();}else{render();if(nxAccountSession&&!accountBusy)void nxAccountCheck().then(render).catch(e=>{accountMessage(nxAccountErrorMessage(e),'error');render();});}if(!editor.hidden)draw();};
        return panel;
    }

    // Names omitted from the shared HUD dictionary stay local to the shop.
    const nxShopPt=[
        {13:'Maldição do Rei Abóbora'},
        [null,'Bigode','Óculos de sol','Boné amarelo','Boné azul','Boné roxo','Boné verde','Laço rosa',
            'Óculos 3D','Cicatriz','Turbante','Bandagem','Óculos malucos','Focinho de vaca','Cenoura','Chifre',
            'Presa','Cabelo de mamute','Orelhas de mamute','Folha','Bigode preto','Cartola de neve','Gorro azul',
            'Gorro verde','Gorro roxo','Gorro laranja','Cachecol amarelo','Cachecol vermelho','Cachecol verde',
            'Nariz vermelho','Máscara','Guirlandas','Pelo de cachorro','Pregos','Chifres','Olhos alienígenas 1',
            'Olhos saltados','Orelhas de goblin','Cérebro','Machado','Hannibal','Máscara facial','Gorro verde',
            'Gorro cinza','Gorro de neve','Gorro rosa','Cachecol Pottah','Ciborgue','Chapéu de bolota','Orelhas de coelho',
            'Olhos alienígenas 2','Orelhas de lobo','Bico de pato','Orelhas de macaco','Boné de domador','Boné amarelo',
            'Boné cinza','Boné azul','Pétalas de margarida','Máscara de cavaleiro','Cabelo azul','Auréola de anjo',
            'Cabelo preto','Cabelo branco','Máscara misteriosa','Máscara do Jason'],
        [null,'Cauda de mamute','Asas de dragão','Espadas','Capa azul','Capa de Natal','Capa veloz','Guirlanda',
            'Elfo bebê','Presente','Bolsa amarela','Caldeirão','Abóbora','Tridente','Capa de vampiro','Vassoura',
            'Foice','Asas de morcego','Doces','Esqueleto','Capa fantasma','Planta','Rosa','Asas de cupido',
            'Mapa do tesouro','Telefone','Algodão-doce','Maçã do amor','Mochila de urso','Mochila de cervo','Pipoca',
            'Refrigerante','Mochila','Varinha mágica','Dia dos Namorados','Mochila de tentáculos','Asas de demônio',
            'Asas de anjo','Manivela','Pinheiro','Carta de bobo da corte','Bum!','Bandeira dos EUA','Bandeira da UE',
            'Bandeira da Ásia','Bandeira internacional','Faca']
    ];
    function nxShopStatus(){
        const el=get('nx-shop-status');if(!el||cfg.slateTab!=='shop')return;
        setText(el,!cfg.nexusPeers||!cfg.nexusPublicConsent?'Only you can see this. Enable NEXUS Peers to share.':
            !nxRankSharing()?'Waiting for a match and relay connection.':
            !peerRelayGear?'Waiting for cosmetic support on the relay.':
            cfg.showNexusPeerArrows===false&&!peerRelayArrowVisibility?'Sharing paused.':
            nxAccountSession?.share&&!peerAccountBound?'Waiting for account verification.':
            'Visible to updated NEXUS peers in this room.');
    }
    function nxShopPanel(){
        const make=(tag,cls='',text='')=>{
            const el=document.createElement(tag);el.className=cls;el.textContent=text;
            if(tag==='button')el.type='button';
            return el;
        };
        const section=make('section','aio-appearance-section');
        section.dataset.aioGroup='NEXUS Shop';section.id='nx-shop';
        const title=make('h3','aio-skin-heading','NEXUS Shop');
        const note=make('p','aio-hat-selected','Visual only. No purchases or stat changes. Remove the hat to restore your usual skins.');
        const status=make('p','aio-hat-selected');status.id='nx-shop-status';status.setAttribute('role','status');
        const tabs=make('div','aio-skin-tabs'),search=make('input','aio-community-input');
        search.type='search';search.placeholder='Search';search.setAttribute('aria-label','Search');
        const box=make('div','nx-shop-preview aio-appearance-card'),canvas=make('canvas');
        canvas.width=canvas.height=256;canvas.setAttribute('aria-hidden','true');
        const info=make('div','nx-shop-info'),label=make('strong'),equipped=make('span','aio-hat-selected');
        label.setAttribute('aria-live','polite');
        const action=make('button','aio-skin-tab'),reset=make('button','aio-skin-tab','Reset');
        const grid=make('div','nx-shop-grid'),empty=make('p','aio-hat-selected','No results');
        let slot=0,selected=nxShopLook[0]||1,language=null;
        const trail=make('div','nx-shop-buttons');
        trail.append(action,reset);info.append(label,equipped,trail);box.append(canvas,info);
        section.append(title,note,status,tabs,box,grid,empty);
        const names=['Hats','Accessories','Back items'];
        const itemName=(i,id)=>language==='pt'&&nxShopPt[i][id]||nxLangText(nxShopNames[i].get(id));
        const normalize=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        function preview(){
            const look=nxShopLook.slice();look[slot]=selected;
            const on=nxShopLook[slot]===selected;
            const image=nxShopImage(nxShopPath(slot,selected));
            const loading=!image.complete,missing=!loading&&!nxAiReady(image);
            setText(label,itemName(slot,selected)+' · #'+selected);
            setText(equipped,nxShopLook.map((id,i)=>itemName(i,id)).filter(Boolean).join(' · ')||'Original');
            setText(action,on?'Unequip':loading?'Loading…':missing?'Unavailable':'Equip');
            action.disabled=!on&&(loading||missing);reset.disabled=!nxShopLook.some(Boolean);
            for(const tile of grid.children){
                const id=Number(tile.dataset.item);
                tile.setAttribute('aria-pressed',String(selected===id));
                tile.classList.toggle('nx-equipped',id===nxShopLook[slot]);
            }
            const c=canvas.getContext('2d');if(!c)return;
            const body=nxShopImage('skins/body0'),arm=nxShopImage('skins/arm0');
            const [hat,front,back]=look.map((id,i)=>nxShopReady(look,i));
            c.clearRect(0,0,256,256);c.save();
            try{
                c.translate(128,136);c.rotate(Math.PI/2);
                const size=Math.max(150,...[hat,front,back].filter(Boolean).map(img=>Math.max(img.naturalWidth,img.naturalHeight)/2));
                c.scale(226/size,226/size);
                const paint=(img,x=0,y=0)=>{if(nxAiReady(img))nxShopPaint(c.drawImage,c,img,x,y);};
                paint(back);paint(arm,23,23);c.scale(1,-1);paint(arm,23,23);c.scale(1,-1);
                paint(body);paint(front);if(hat)paint(hat,-nxShopHats.get(look[0])[1]);
            }finally{c.restore();}
        }
        // Watch only the current preview. Never start a catalog download on page load.
        const watching=new Set();
        function refresh(){
            for(const img of watching){img.removeEventListener('load',preview);img.removeEventListener('error',preview);}
            watching.clear();
            const look=nxShopLook.slice();look[slot]=selected;
            for(const path of ['skins/body0','skins/arm0',...look.map((id,i)=>nxShopPath(i,id))]){
                const img=nxShopImage(path);if(!img||img.complete)continue;
                watching.add(img);img.addEventListener('load',preview);img.addEventListener('error',preview);
            }
            preview();nxShopStatus();
        }
        function render(){
            const q=normalize(search.value.trim());
            const items=[...nxShopNames[slot]].filter(([id,name])=>!q||normalize(name).includes(q)||
                normalize(itemName(slot,id)).includes(q)||String(id)===q.replace(/^#/,''));
            if(items.length&&!items.some(([id])=>id===selected))selected=items[0][0];
            for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.slot)===slot));
            grid.replaceChildren();empty.hidden=!!items.length;box.hidden=!items.length;
            for(const [id] of items){
                const tile=make('button'),img=make('img'),caption=make('span','',itemName(slot,id));
                tile.dataset.item=id;tile.setAttribute('aria-label',itemName(slot,id)+' #'+id);
                img.alt='';img.loading='lazy';img.decoding='async';img.draggable=false;
                img.addEventListener('error',()=>{img.hidden=true;},{once:true});
                img.src=location.origin+'/img/'+nxShopPath(slot,id)+'.png';
                tile.append(img,caption,make('small','','#'+id));
                tile.addEventListener('click',()=>{
                    selected=id;refresh();
                    if(box.getBoundingClientRect().bottom<get('aio-options').getBoundingClientRect().top)
                        box.scrollIntoView({block:'nearest'});
                });
                grid.append(tile);
            }
            if(items.length)refresh();
        }
        for(const [index,name] of names.entries()){
            const tab=make('button','aio-skin-tab',name);tab.dataset.slot=index;
            tab.addEventListener('click',()=>{slot=index;search.value='';selected=nxShopLook[slot]||1;render();});
            tabs.append(tab);
        }
        tabs.append(search);search.addEventListener('input',render);
        function commit(){
            cfg.shopItems=nxShopLook.slice();save();refresh();publishPeerPosition(performance.now());
        }
        action.addEventListener('click',()=>{
            if(nxShopLook[slot]===selected)nxShopLook[slot]=0;
            else if(nxAiReady(nxShopImage(nxShopPath(slot,selected))))nxShopLook[slot]=selected;
            else return;
            commit();
        });
        reset.addEventListener('click',()=>{nxShopLook.fill(0);commit();});
        section.openShop=()=>{
            if(language!==nxHudLanguage()){language=nxHudLanguage();render();}
            else nxShopStatus();
        };
        return section;
    }

    function createHatSkinSection(){
        const section=document.createElement('section');section.id='aio-hat-skins';section.dataset.aioGroup='Hat skins';section.className='aio-appearance-section';
        const title=document.createElement('h3');title.className='aio-skin-heading';title.textContent='Hat skins';
        const catalog=document.createElement('div');catalog.className='aio-community-catalog';
        const collapsed=new Set();
        const hint=document.createElement('p');hint.className='aio-hat-selected';hint.textContent='People icon: local skins for other players, when NEXUS Peers is connected.';
        const sources=document.createElement('div');sources.className='nx-skin-sources';sources.setAttribute('aria-label','Skin source');
        let source=['all','ai','players'].includes(cfg.hatSkinSource)?cfg.hatSkinSource:'all';
        for(const [id,label] of [['all','All'],['ai','AI'],['players','Players']]){const tab=document.createElement('button');tab.type='button';tab.className='aio-skin-tab';tab.dataset.nxSkinSource=id;tab.textContent=label;tab.addEventListener('click',()=>{source=id;cfg.hatSkinSource=id;save();render();});sources.append(tab);}
        const communityButton=document.createElement('button');communityButton.type='button';communityButton.className='aio-skin-tab';communityButton.textContent='Community';
        const community=createCommunityHatStore(()=>render());
        communityButton.addEventListener('click',()=>{const show=community.hidden;catalog.hidden=sources.hidden=hint.hidden=show;communityButton.textContent=show?'My skins':'Community';if(show)community.open();else{community.hidden=true;render();}});
        section.nxRefreshGlobal=()=>{source=['all','ai','players'].includes(cfg.hatSkinSource)?cfg.hatSkinSource:'all';render();};
        function render(){
            catalog.replaceChildren();
            for(const b of sources.children)b.setAttribute('aria-pressed',String(b.dataset.nxSkinSource===source));
            const owned=nxCommunityOwned();
            for(const [active,category] of NX_HAT_FAMILIES){
                const group=document.createElement('div');group.className='aio-community-category';
                const header=document.createElement('button');header.type='button';header.className='aio-skin-tab aio-community-category-toggle';
                const body=document.createElement('div');
                const status=document.createElement('p');status.className='aio-hat-selected';status.dataset.nxHatSelected=String(active);
                const grid=document.createElement('div');grid.className='aio-skin-grid';
                const ownCommunity=owned.filter(x=>x.hat===active).map(meta=>({...meta,community:true,src:nxCommunityLookup(meta.id,meta.hat)?.src}));
                const all=[...(active===14?ALL_WINTER_SKINS:[{id:'original',label:'Original'},...(nxHatCatalog.get(active)||[])]),...ownCommunity];
                const skins=nxSkinSort(nxSkinFilter(all,source),active);
                const paint=()=>{const closed=collapsed.has(active);body.hidden=closed;header.textContent=(closed?'▸ ':'▾ ')+category+' ('+skins.length+')';header.setAttribute('aria-expanded',String(!closed));};
                header.addEventListener('click',()=>{if(collapsed.has(active))collapsed.delete(active);else collapsed.add(active);paint();});
                paint();body.append(status,grid);group.append(header,body);catalog.append(group);
                const selected=active===14?cfg.winterHatSkin:(cfg.hatSkins?.[active]||'original');
                for(const skin of skins){
                    const tile=document.createElement('div');tile.className='aio-skin-tile';
                    const card=document.createElement('button');card.type='button';card.className='aio-skin-card';
                    if(active===14)card.dataset.winterSkin=skin.id;
                    card.classList.toggle('aio-skin-active',selected===skin.id);card.setAttribute('aria-pressed',String(selected===skin.id));
                    const image=document.createElement('img');image.alt=skin.label;image.draggable=false;image.loading='lazy';image.decoding='async';
                    if(skin.src)image.src=skin.src;
                    else if(skin.community)nxCommunityLoad(skin.id).then(record=>{if(image.isConnected&&record?.hat===skin.hat)image.src=record.src;});
                    else {image.dataset.nxOriginal=String(active);const src=nxNativeOriginal(active);if(src)image.src=src;else image.style.visibility='hidden';}
                    const label=document.createElement('span');label.textContent=skin.label;
                    if(skin.realistic){card.style.borderColor='#9b8964';card.title='Realistic material illustration';}
                    card.append(image,label);card.addEventListener('click',e=>{
                        e.stopPropagation();
                        if(active===14){cfg.winterHatSkin=skin.id;if(skin.id!=='original')winterHatImage(skin.id);patchWinterHatUi();publishPeerPosition(performance.now());}
                        else {if(!cfg.hatSkins||typeof cfg.hatSkins!=='object'||Array.isArray(cfg.hatSkins))cfg.hatSkins={};cfg.hatSkins[active]=skin.id;nxHatImage(active);nxHatShopUi();publishPeerPosition(performance.now());}
                        save();render();
                    });
                    const actions=document.createElement('div');actions.className='nx-skin-actions';
                    actions.append(nxSkinStar(active,skin.id,skin.label,render),createHatCopyButton(image,skin.label),nxOthersSkinButton(active,skin,render));
                    if(skin.community){const remove=document.createElement('button');remove.type='button';remove.className='aio-skin-copy aio-community-remove';remove.textContent='×';remove.title='Remove from collection';remove.setAttribute('aria-label',remove.title);remove.addEventListener('click',e=>{e.stopPropagation();nxCommunitySetOwned(skin,false);render();});actions.append(remove);}
                    tile.append(card,actions);grid.append(tile);
                }
                if(!skins.length){const empty=document.createElement('p');empty.className='aio-hat-selected';empty.textContent=source==='players'?'Add skins from Community.':'No skins in this category';grid.append(empty);}
                status.textContent='Selected: '+(all.find(x=>x.id===selected)?.label||'Original');
            }
        }
        section.append(title,communityButton,sources,hint,catalog,community);render();return section;
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',nxHatShopUi,{once:true});else nxHatShopUi();
    if(selectedWinterSkin().id!=='original')winterHatImage(selectedWinterSkin().id);

    // Hold the last confirmed equipped hat through incomplete snapshots.
    // Only a new valid self snapshot or a life reset changes concealment.
    function ownStealthNickname(){
        if(!alive||!ownNameplateState||![1,10].includes(ownNameplateState.hat))return '';
        return peerPlayerNames.get(ws)?.get(ownNameplateState.globalId)||ownSpawnNickname;
    }
    function ownStealthNameAt(label,nickname,x,y,w,h){
        if(!nickname||String(label).trim()!==nickname||!Number.isFinite(x)||!Number.isFinite(y)||w<=0||h<=0)return false;
        // Allow for camera interpolation, zoom and text alignment. Exclude
        // edge HUD areas (including the leaderboard and ping).
        return Math.abs(x-w/2)<=Math.min(w*.22,h*.14)&&Math.abs(y-h/2)<=h*.24;
    }
    function ownNameplatePoint(matrix,x,y){
        if(!matrix||![matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f,x,y].every(Number.isFinite))return null;
        return {x:matrix.a*x+matrix.c*y+matrix.e,y:matrix.b*x+matrix.d*y+matrix.f};
    }
    function hideOwnStealthText(ctx,text,x,y,maxWidth){
        if(ctx.canvas?.id!=='game-canvas')return false;
        const nick=ownStealthNickname();
        if(!nick||String(text).trim()!==nick)return false;
        let width=ctx.measureText(text).width;
        if(Number.isFinite(maxWidth)&&maxWidth>0)width=Math.min(width,maxWidth);
        if(!Number.isFinite(width))width=0;
        const align=ctx.textAlign,rtl=ctx.direction==='rtl';
        const offset=align==='left'||align==='start'&&!rtl||align==='end'&&rtl?width/2:align==='right'||align==='end'&&!rtl||align==='start'&&rtl?-width/2:0;
        const p=ownNameplatePoint(ctx.getTransform(),x+offset,y);
        return !!p&&ownStealthNameAt(text,nick,p.x,p.y,ctx.canvas.width,ctx.canvas.height);
    }
    function ownNameplateSpriteCenter(matrix,args,w,h){
        const d=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?args.slice(4):null;
        if(!d||!d.every(Number.isFinite))return null;
        const [x,y,dw,dh]=d,p=ownNameplatePoint(matrix,x+dw/2,y+dh/2);
        if(!p)return null;
        p.height=Math.hypot(matrix.c*dh,matrix.d*dh)+Math.abs(matrix.b*dw);
        return p;
    }

    // Official rank catalog, cosmetic local badge only. No account or packet changes.
    // ID 19 uses the owner-supplied game URL; its official name is not verified.
    // ID 20 is a NEXUS-only cosmetic slot, not a claimed official rank.
    const NX_RANK_GOLD_SKULL=20,NX_RANK_NATIVE_MAX=19;
    const nxRankGoldSkull='data:image/webp;base64,UklGRtIGAABXRUJQVlA4WAoAAAAwAAAAQwAALAAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZBTFBIoAEAAA2Qa217GjnvhqoFbx9mtsLpxiclM1WjqXK2YqxmuY2nCkPNdhv0nFSpIl9BmLrlvYABa/TvSR0RE8ByG4Q+5TBSWmHCr1aC/CaSJ1+7tE/c9dWOugXkunYDqK6kAEGgvCrTJknwEoBALwGcGw2mrYRU3V4Beu3hc9T2VBDEX6i+q4K27hEbGzdUqz1O1nPtNWpeeGVD4fr6FV8tHHeOjTZuuNdxO9t53L/6ejqTEoAymf4fp73lwCgBJlsHAr+eNxlGkNhW0vVtzIvAvzBSw+vqaptH6PAU8YgBEqBZyho4162/opHeNtpFThznYtrlAUaJSyE6Ly4CM5MTNv8A0E+EPQf4ulFYXEHqyzJVukJRJaomaaeg9FU1upQWM5OndiGnhfy7Rr2FsE3GFeoPu0SUyTiyUQtIi1kobCw6Vy6SfaQc+k7NjHzGZtJ17K5DTwewfe9P0Zl0CvsjaWm9EzPhBxoZdR48d2J9o+LoA42O4vezn7Y3YP7kR9ycPnZS+5a+v3qAu+GTFLy7Vyvmaa74nk+QOH3zaYCZhnmUZ2goVlA4IDwDAACQDwCdASpEAC0APpk8mEgloyIhMzVcALATCWwAtvwSRrnKxjdt7zz3RAdRXvKtd0eJQaxZV2izBmfz6i9gr9Z+skom2Jo3SwyPsX9pCYuUOgcZy0UHIPVKRgP+YT6r4M5GrgbuA0BuavaNAep+HlqxejWqAjCFRiF37MbZyeRc3Rs8ziQgAP7+zWoehJXLGGJsJGtcK7s7Y0y1Zfb/7I39/GX+SXtJfoRmmiJFmdaRChwbgVFyzip1cfq+GqOC54m0Flzw8bNhNFP0ZKrTn5txVpOQ/8lQtQ4kLTevZ4QbHcPRDQuHp8FF8N9xSp/OggT427XEAeH2pbcCZCFft+2LlZf6i8U7i9LleC0dkBEap5E0cFq2gZgK+fBCQASFwtfjbsf4QLezEieygIXy7nrLFBOKmeUmeiI19XSN6iXzvicGwwc5qH0EdP/EYz0CozA9XIv9m7GuJDwjpREr5LfVeJk9D9RYMNGR0gtuvMTEMLJlV7/tLG3xMFf9+lxw9WJdamIC2MLMu20Gn3TK7YCGK/YvCYMFfna+/UAcE7oY0Io3Y/EACjjt8uEZM6s94jxOv5afT6FOveUmsbrs76zDhgiIwbtsMjwl87H5dJsS0nEONeDTbtHc+bs/brd6YWoc80QmOzx816JbsXOGF6jrrq06SFrQY9jbVdXDCrzbfFoPHNvvcloF/t9rWxl7mGNlxzed4y3iz2fpEIQujybeLwgyPkyhQV63FAmZDSUQ8uh5ktBctY5J0w0fDD4hL81SU6VtfGSv7T8gsvYcw7PxmpQADr8YJdwfqtnA5UPwHLuSIbl6LcKIg1Uf0DKFwYJ3FoZsFR+s6hI0iFAZXhg5yO0Qal7fcj7c3Xln9QOBrkukfUKtUYnxqn2dbZrNnrDelPILEYNAQqXsMDetUFY+bryXx8QAHzg75QU9Qb0LRU+6vmEAMzDCnwpxoY8V+SOaFklSxkFhTuqNBxHdHxYKJRdbMZYP4w7LxbUD42fc8tKsI45dkkbdHPSwLuq5QE2AbZexu1QLg0THjoDkW9v+VlaT/axgHgvhZikJKmMUT8a1PRImG+e+qjCN9TmnxJclYbFHEX0+d+RAAAA=';
    const nxRankNames=Object.freeze(['Wood','Stone','Copper','Bronze','Silver','Gold','Diamond','Emerald','Ruby','Platinum','Amber','Mystic','Divine','Immortal','Draconic','Celestial','Radiant','Astral','Eternal','Rank 19','Gold Skull']);
    function nxRankId(value){
        return Number.isInteger(value)&&value>=0&&value<nxRankNames.length?value:-1;
    }
    function nxRankVariant(src){
        if(typeof src!=='string')return null;
        const raw=src.startsWith('/img/ui/')?'https://sploop.io'+src:src;
        const m=raw.match(/^(https:\/\/(?:[a-z0-9-]+\.)*sploop\.io\/img\/ui\/(?:big[-_])?rank[-_]?)(\d+)(\.(?:png|webp))(?:[?#].*)?$/i);
        return m&&nxRankId(Number(m[2]))>=0&&Number(m[2])<=NX_RANK_NATIVE_MAX?{prefix:m[1],ext:m[3],id:Number(m[2])}:null;
    }
    function nxRankUrl(id,variant=null){
        if(nxRankId(id)<0)return null;
        if(id===NX_RANK_GOLD_SKULL)return nxRankGoldSkull;
        if(variant){
            const candidate=variant.prefix+id+variant.ext;
            if(nxRankVariant(candidate)?.id===id)return candidate;
        }
        return 'https://sploop.io/img/ui/rank'+id+'.png';
    }
    // Prefer the native rank rectangle; learn the original geometry for fallback.
    // v2 uses font size rather than nickname ink height, which varies by glyph.
    // The fallback is a screenshot-based estimate, not a measured native slot.
    const NX_RANK_CAL_KEY='NEXUS.rank.calibration.v3';
    const NX_RANK_BASE=Object.freeze({side:'right',w:1.45,h:1.60,gap:.24,dy:0});
    // Ship the existing geometry to every installation. A preset is not
    // a local measurement; keep its sample count at zero.
    const NX_RANK_PRESET=Object.freeze({v:2,...NX_RANK_BASE,samples:0,source:'preset'});
    const nxRankCalStats={nativeAssets:0,bodyAnchors:0,nameLabels:0,cachedRankPairs:0,candidatePairs:0,accepted:0,rejected:0,unmatched:0,offscreenRankAssets:0,canvasFallbackDraws:0,canvasFallbackErrors:0,pixelReads:0,pixelErrors:0,pixelMatches:0,pixelCacheHits:0,nativeReplacements:0,cachedReplacements:0,styledAssets:0,styleErrors:0};
    function nxRankCalValid(c){
        if(c?.source==='preset')return c.v===2&&c.samples===0&&['side','w','h','gap','dy'].every(k=>c[k]===NX_RANK_PRESET[k]);
        return !!(c&&c.v===2&&['left','right'].includes(c.side)&&Number.isInteger(c.samples)&&c.samples>=5&&
            [c.w,c.h,c.gap,c.dy].every(Number.isFinite)&&c.w>=.25&&c.w<=4&&c.h>=.25&&c.h<=4&&c.gap>=0&&c.gap<=1.5&&Math.abs(c.dy)<=1.2);
    }
    function nxRankCalRead(){
        try{const c=JSON.parse(localStorage.getItem(NX_RANK_CAL_KEY));return nxRankCalValid(c)&&c.side==='right'?c:null;}catch{return null;}
    }
    function nxRankCalLoad(){
        const saved=nxRankCalRead();if(saved)return {cal:saved,stored:true};
        const cal={...NX_RANK_PRESET};let stored=false;
        try{localStorage.setItem(NX_RANK_CAL_KEY,JSON.stringify(cal));stored=true;}catch{}
        return {cal,stored};
    }
    const nxRankInitialCal=nxRankCalLoad();
    let nxRankCal=nxRankInitialCal.cal,nxRankCalSamples=[],nxRankCalAt=-Infinity,nxRankCalStored=nxRankInitialCal.stored,nxRankCalPending=[],nxRankCalMessage='',nxRankCalUiAt=-Infinity;
    const nxRankRaw=new Map();
    function nxRankCalSample(rank,label){
        if(!rank||!label||![rank.x,rank.y,rank.w,rank.h,label.x,label.y,label.w,label.h,label.em].every(Number.isFinite)||
           rank.w<=0||rank.h<=0||label.h<=0||label.w<=0||label.em<=0)return null;
        const em=label.em,left=label.x-rank.x-rank.w,right=rank.x-label.x-label.w;
        const side=left>=-em*.12?'left':right>=-em*.12?'right':null;if(!side)return null;
        const c={v:2,samples:5,side,w:rank.w/em,h:rank.h/em,gap:Math.max(0,side==='left'?left:right)/em,dy:(rank.y+rank.h/2-label.y-label.h/2)/em};
        return nxRankCalValid(c)?c:null;
    }
    function nxRankCalNear(a,b){
        return a.side===b.side&&Math.abs(a.w-b.w)<=.25*Math.max(a.w,b.w)&&Math.abs(a.h-b.h)<=.25*Math.max(a.h,b.h)&&Math.abs(a.gap-b.gap)<=.24&&Math.abs(a.dy-b.dy)<=.24;
    }
    function nxRankCalCombine(samples){
        if(samples.length<5)return null;
        const best=samples.map(c=>samples.filter(x=>nxRankCalNear(c,x))).sort((a,b)=>b.length-a.length)[0];
        if(best.length<5||best.length/samples.length<.75)return null;
        const median=k=>{const a=best.map(c=>c[k]).sort((a,b)=>a-b),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
        return {v:2,side:best[0].side,w:median('w'),h:median('h'),gap:median('gap'),dy:median('dy'),samples:best.length};
    }
    function nxRankCalReport(){
        return {schema:2,version:NX_VERSION,calibration:nxRankCal,stored:nxRankCalStored,provisional:{...NX_RANK_BASE},pendingSamples:nxRankCalSamples.length,appearance:{fallbackAlpha:NX_RANK_FALLBACK_ALPHA,outlineFloor:NX_RANK_OUTLINE_FLOOR,observed:nxRankObservedPaint},counts:{...nxRankCalStats},assets:nxRankNames.map((name,id)=>{const img=nxRankImages.get(id);return {id,name,width:img?.naturalWidth||0,height:img?.naturalHeight||0,ready:!!(img?.complete&&img.naturalWidth&&img.naturalHeight)};})};
    }
    function nxRankCalStatus(){
        const el=get('nx-rank-cal-status');if(!el)return;
        const summary=nxRankCal?.source==='preset'?'Built-in geometry ready'+(nxRankCalStored?' · saved':' · storage unavailable')+' · optional refinement '+Math.min(5,nxRankCalSamples.length)+'/5':
            (nxRankCalStored?'Saved · ':'Measured (storage unavailable) · ')+nxRankCal.side+' · '+nxRankCal.samples+' consistent samples · '+nxRankCal.w.toFixed(2)+' × '+nxRankCal.h.toFixed(2)+' font sizes';
        el.textContent=summary+' | Native icons: '+nxRankCalStats.nativeAssets+' · Pixel matches: '+nxRankCalStats.pixelMatches+' · Names: '+nxRankCalStats.nameLabels+' · Accepted: '+nxRankCalStats.accepted+' · Canvas draws: '+nxRankCalStats.canvasFallbackDraws+(nxRankCalMessage?' | '+nxRankCalMessage:'');
    }
    function nxRankCalObserve(rank,label,now){
        if(now-nxRankCalAt<100)return false;
        nxRankCalStats.candidatePairs++;
        const c=nxRankCalSample(rank,label);if(!c||c.side!=='right'||Math.abs(c.dy)>.65){nxRankCalStats.rejected++;return false;}
        nxRankCalAt=now;nxRankCalStats.accepted++;nxRankCalSamples.push(c);if(nxRankCalSamples.length>9)nxRankCalSamples.shift();
        const result=nxRankCalCombine(nxRankCalSamples);
        if(result&&(!nxRankCal||!nxRankCalNear(nxRankCal,result)||nxRankCal.samples<result.samples)){
            nxRankCal=result;nxRankCalStored=false;try{localStorage.setItem(NX_RANK_CAL_KEY,JSON.stringify(result));nxRankCalStored=true;}catch{}
        }
        nxRankCalStatus();return true;
    }
    function nxRankCalReset(){
        nxRankCal={...NX_RANK_PRESET};nxRankCalSamples=[];nxRankCalAt=-Infinity;nxRankCalStored=false;nxRankRaw.clear();nxRankCalPending=[];
        for(const k of Object.keys(nxRankCalStats))nxRankCalStats[k]=0;
        try{localStorage.removeItem(NX_RANK_CAL_KEY);localStorage.removeItem('NEXUS.rank.calibration.v1');localStorage.removeItem('NEXUS.rank.calibration.v2');}catch{}
        try{localStorage.setItem(NX_RANK_CAL_KEY,JSON.stringify(nxRankCal));nxRankCalStored=true;}catch{}
        nxRankCalMessage='Built-in geometry restored. Ready now.';nxRankCalStatus();
    }
    function nxRankCalPair(p,canvas,now){
        const r=nxRankRaw.get(p.id),l=nxRankLabels.get(p.id);
        if(!nxRankFresh(r,canvas,now,80)||!nxRankFresh(l,canvas,now,80)||r.frame!==l.frame)return;
        nxRankCalObserve(r.box,l.box,now);
    }
    // Only learn from a confirmed same-player native pair. A global
    // nearest-name match can learn another player's badge as a left slot.
    function nxRankCalFlush(canvas,now){
        if(!canvas)return;
        nxRankCalPending=[];
        if(now-nxRankCalUiAt>=500){nxRankCalUiAt=now;nxRankCalStatus();}
    }
    function nxRankCalBox(label,cal,side){
        const em=Number.isFinite(label.em)&&label.em>0?label.em:label.h,geometry=nxRankCalValid(cal)?cal:NX_RANK_BASE;
        const width=em*geometry.w,height=em*geometry.h,gap=em*geometry.gap,dy=em*geometry.dy;
        const which=side==='left'||side==='right'?side:geometry.side;
        return {x:which==='left'?label.x-gap-width:label.x+label.w+gap,y:label.y+label.h/2+dy-height/2,w:width,h:height};
    }

    const nxRankAnchors=new Map(),nxRankLabels=new Map(),nxRankNative=new Map(),nxRankImages=new Map(),nxRankCopies=new WeakMap();
    // Keep recognition templates on canonical assets. Alternate families
    // are requested only after observing them in a native draw.
    const nxRankVariantImages=new Map(),nxRankStyledImages=new WeakMap(),NX_RANK_FALLBACK_ALPHA=1;
    const NX_RANK_OUTLINE_FLOOR=Object.freeze([42,45,35]);
    let nxRankRaf=0,nxRankPreloaded=false,nxRankObservedPaint=null;
    function nxRankForPlayer(wearer,self,local,peers,now,sharing){
        if(!wearer||[1,10].includes(wearer.hat))return -1;
        if(wearer.id===self)return nxRankId(local);
        if(!sharing)return -1;
        const matches=[...peers.values()].filter(p=>p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500&&Math.hypot(wearer.x-p.x,wearer.y-p.y)<=350);
        return matches.length===1&&!nxBlockedUsers.has(matches[0].accountId)?nxRankId(matches[0].rank):-1;
    }
    function nxRankSharing(){return !!(cfg.nexusPeers&&cfg.nexusPublicConsent&&peerSocket?.readyState===1);}
    function nxRankImage(id){
        if(nxRankId(id)<0)return null;
        if(!nxRankImages.has(id)){const img=new Image();img.src=nxRankUrl(id);nxRankImages.set(id,img);}
        const img=nxRankImages.get(id);return img.complete&&img.naturalWidth>0&&img.naturalHeight>0?img:null;
    }
    function nxRankWorldImage(id,variant=null){
        if(nxRankId(id)<0)return null;
        const url=nxRankUrl(id,variant);
        if(url===nxRankUrl(id))return nxRankImage(id);
        if(!nxRankVariantImages.has(url)){
            if(nxRankVariantImages.size>=4*(NX_RANK_NATIVE_MAX+1))return nxRankImage(id);
            const img=new Image();img.src=url;nxRankVariantImages.set(url,img);
        }
        const img=nxRankVariantImages.get(url);
        return img.complete&&img.naturalWidth>0&&img.naturalHeight>0?img:nxRankImage(id);
    }
    function nxRankAlpha(value,fallback=1){
        return Number.isFinite(value)&&value>=0&&value<=1?value:fallback;
    }
    function nxRankPaintRead(ctx,variant=null,baked=1){
        const alpha=nxRankAlpha(ctx?.globalAlpha)*nxRankAlpha(baked);
        const quality=['low','medium','high'].includes(ctx?.imageSmoothingQuality)?ctx.imageSmoothingQuality:'high';
        return {alpha,variant,smoothing:ctx?.imageSmoothingEnabled!==false,quality};
    }
    function nxRankLearnPaint(paint){
        if(paint&&paint.alpha>=.2&&paint.alpha<=1)nxRankObservedPaint=paint;
    }
    function nxRankFallbackPaint(ctx){
        const paint=nxRankObservedPaint||{alpha:NX_RANK_FALLBACK_ALPHA,variant:null,smoothing:true,quality:'high'};
        // A whole-icon opacity cap desaturates the interior against grass.
        // Keep scene opacity and correct the artwork's dark pixels instead.
        return {...paint,alpha:nxRankAlpha(ctx.globalAlpha),smoothing:true,quality:'high'};
    }
    function nxRankWorldAlpha(current,observed=1){
        return Math.min(nxRankAlpha(current),nxRankAlpha(observed));
    }
    function nxRankStylePixels(data){
        // Screenshot comparison: original dark pixels cluster near RGB
        // 47/49/40; opaque fake near 5/5/0. Brown interiors already agree.
        // Lift near-neutral dark tones smoothly, without changing alpha
        // or the saturated artwork. This is a fixed estimate, not a native
        // asset measurement, and is shared by self and peer rendering.
        for(let i=0;i<data.length;i+=4){
            if(!data[i+3])continue;
            const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b);
            const weight=Math.max(0,Math.min(1,(85-hi)/55))*Math.max(0,Math.min(1,(32-(hi-lo))/20));
            if(!weight)continue;
            for(let c=0;c<3;c++)data[i+c]=Math.round(data[i+c]+Math.max(0,NX_RANK_OUTLINE_FLOOR[c]-data[i+c])*weight);
        }
        return data;
    }
    function nxRankStyledImage(image,draw){
        if(!image||typeof draw!=='function')return image;
        if(nxRankStyledImages.has(image))return nxRankStyledImages.get(image);
        const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
        if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w*h>262144)return image;
        try{
            const c=document.createElement('canvas');c.width=w;c.height=h;
            const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('rank canvas');
            draw.call(ctx,image,0,0,w,h);
            const pixels=ctx.getImageData(0,0,w,h);nxRankStylePixels(pixels.data);ctx.putImageData(pixels,0,0);
            nxRankStyledImages.set(image,c);nxRankCalStats.styledAssets++;return c;
        }catch{
            // A cross-origin/tainted asset must not break game rendering.
            nxRankStyledImages.set(image,image);nxRankCalStats.styleErrors++;return image;
        }
    }
    function nxRankApplyPaint(ctx,paint,mode='multiply'){
        const alpha=nxRankAlpha(paint?.alpha),current=nxRankAlpha(ctx.globalAlpha);
        ctx.globalAlpha=mode==='absolute'?alpha:current*alpha;
        if(paint&&typeof paint.smoothing==='boolean')ctx.imageSmoothingEnabled=paint.smoothing;
        if(paint&&['low','medium','high'].includes(paint.quality)&&'imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality=paint.quality;
    }
    function nxRankPreload(){
        if(nxRankPreloaded)return;
        nxRankPreloaded=true;for(let i=0;i<nxRankNames.length;i++)nxRankImage(i);
    }
    function nxRankActive(){return alive&&ownPosition&&!document.hidden;}
    function nxRankServerName(p){return String(peerPlayerNames.get(ws)?.get(p.globalId)||'').trim();}
    function nxRankName(p){return nxRankServerName(p)||String(p.id===myId?ownSpawnNickname||'':'').trim();}
    function nxRankGuestName(label){return typeof label==='string'&&/^Sploop\.io#\d{1,10}$/i.test(label);}
    function nxRankWearers(){return [{...ownPosition,id:myId},...playerDirections];}
    function nxRankFresh(a,c,now,ttl=350){return !!(a&&a.canvas===c&&a.life===creatorLife&&now>=a.at&&now-a.at<=ttl);}
    function nxRankCapture(ctx,img,args){
        if(!nxRankActive()||ctx.canvas?.id!=='game-canvas'||!nxCommunityBodyAsset(img.currentSrc||img.src||nxHatSource(img)))return;
        const now=performance.now(),b=nxCommunityDrawFrame(img,args,ctx.getTransform());
        const wearer=nxAiLayerWearer(b,ctx.canvas.width,ctx.canvas.height,ownPosition,playerDirections,myId,now,winterPositionHistory,'body');
        if(!wearer)return;
        nxRankCalStats.bodyAnchors++;nxRankAnchors.set(wearer.id,{x:b.x,y:b.y,scale:b.scale,size:Math.max(b.frame.w,b.frame.h),at:now,life:creatorLife,canvas:ctx.canvas,frame:nxCommunityFrame});
        return {wearer,b};
    }
    function nxRankAssetId(src){
        const m=typeof src==='string'&&src.match(/(?:^|\/)(?:big[-_])?rank[-_]?(\d+)\.(?:png|webp)(?:[?#].*)?$/i);
        return m&&Number(m[1])<=NX_RANK_NATIVE_MAX?nxRankId(Number(m[1])):-1;
    }
    // Recognize a native badge by artwork, not just by the source filename.
    // Read only small image/crop sources near confirmed names, never the world.
    const nxRankSignatures=new Map(),nxRankPixelCache=new WeakMap(),nxRankScanCache=new WeakMap();
    let nxRankScratch=null,nxRankScratchCtx=null,nxRankProbeAt=0,nxRankProbeCount=0;
    function nxRankSignature(data,w,h,region={x:0,y:0,w,h}){
        if(!data||data.length!==w*h*4)return null;
        const x0=Math.max(0,Math.floor(region.x)),y0=Math.max(0,Math.floor(region.y)),x1=Math.min(w,Math.ceil(region.x+region.w)),y1=Math.min(h,Math.ceil(region.y+region.h));
        let left=x1,right=-1,top=y1,bottom=-1,n=0;
        for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(data[(y*w+x)*4+3]>=40){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);n++;}
        const bw=right-left+1,bh=bottom-top+1;if(n<8||bw<5||bh<5||bw/bh<.2||bw/bh>5)return null;
        const N=16,a=new Float32Array(N*N*4);
        for(let y=0;y<N;y++)for(let x=0;x<N;x++){
            const l=left+Math.floor(x*bw/N),r=left+Math.ceil((x+1)*bw/N),t=top+Math.floor(y*bh/N),bt=top+Math.ceil((y+1)*bh/N);
            let count=0,A=0,R=0,G=0,B=0;
            for(let yy=t;yy<bt;yy++)for(let xx=l;xx<r;xx++){const i=(yy*w+xx)*4,f=data[i+3]/255;A+=f;R+=data[i]*f/255;G+=data[i+1]*f/255;B+=data[i+2]*f/255;count++;}
            const i=(y*N+x)*4;a[i]=R/count;a[i+1]=G/count;a[i+2]=B/count;a[i+3]=A/count;
        }
        return {a,ratio:bw/bh,box:{x:left,y:top,w:bw,h:bh}};
    }
    function nxRankSignatureDistance(a,b){
        if(!a||!b||Math.abs(Math.log(a.ratio/b.ratio))>.42)return Infinity;
        let alpha=0,color=0;
        for(let i=0;i<a.a.length;i+=4){alpha+=Math.abs(a.a[i+3]-b.a[i+3]);color+=Math.abs(a.a[i]-b.a[i])+Math.abs(a.a[i+1]-b.a[i+1])+Math.abs(a.a[i+2]-b.a[i+2]);}
        const n=a.a.length/4;return alpha/n*.65+color/(n*3)*.35;
    }
    function nxRankPixelMatch(sig,templates){
        let best=Infinity,id=-1;
        for(const [key,t] of templates){const d=nxRankSignatureDistance(sig,t);if(d<best){best=d;id=key;}}
        if(best>.105)return null;
        // A cached native badge may already contain opacity from its source
        // canvas. Compare opaque portions to its matching raw template.
        const template=templates.get(id);let num=0,den=0;
        for(let i=3;i<sig.a.length;i+=4){
            const a=template.a[i];if(a<.65)continue;
            num+=sig.a[i]*a;den+=a*a;
        }
        return {id,distance:best,alpha:den>0?Math.max(.2,Math.min(1,num/den)):1};
    }
    function nxRankSourceRect(img,args){
        const w=img?.naturalWidth||img?.width,h=img?.naturalHeight||img?.height;
        if(![w,h].every(Number.isFinite)||w<=0||h<=0)return null;
        const b=args.length===8?{x:args[0],y:args[1],w:args[2],h:args[3]}:{x:0,y:0,w,h};
        return [b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.w>=5&&b.h>=5&&b.x+b.w<=w+.01&&b.y+b.h<=h+.01?b:null;
    }
    function nxRankProbeAllowed(now){
        if(now-nxRankProbeAt>=100){nxRankProbeAt=now;nxRankProbeCount=0;}
        if(nxRankProbeCount>=4)return false;nxRankProbeCount++;return true;
    }
    function nxRankReadPixels(img,b,orig,limit=96){
        if(!img||img.id==='game-canvas'||!b||!orig?.drawImage)return null;
        try{
            if(!nxRankScratch){nxRankScratch=document.createElement('canvas');nxRankScratchCtx=nxRankScratch.getContext('2d',{willReadFrequently:true});}
            const scale=Math.min(1,limit/Math.max(b.w,b.h)),w=Math.max(1,Math.round(b.w*scale)),h=Math.max(1,Math.round(b.h*scale));
            nxRankScratch.width=w;nxRankScratch.height=h;
            orig.drawImage.call(nxRankScratchCtx,img,b.x,b.y,b.w,b.h,0,0,w,h);
            const data=nxRankScratchCtx.getImageData(0,0,w,h).data;nxRankCalStats.pixelReads++;return {data,w,h,sx:b.w/w,sy:b.h/h};
        }catch{nxRankCalStats.pixelErrors++;return null;}
    }
    function nxRankTemplates(orig,now){
        for(let id=0;id<nxRankNames.length;id++){
            if(nxRankSignatures.has(id))continue;
            const img=nxRankImage(id);if(!img)continue;
            if(!nxRankProbeAllowed(now))break;
            const p=nxRankReadPixels(img,nxRankSourceRect(img,[]),orig);
            if(p){const sig=nxRankSignature(p.data,p.w,p.h);if(sig)nxRankSignatures.set(id,sig);}
        }
        return nxRankSignatures;
    }
    function nxRankRecognize(img,args,orig,rec,now){
        const b=nxRankSourceRect(img,args);if(!b||b.w/b.h<.2||b.w/b.h>5)return null;
        const templates=nxRankTemplates(orig,now);if(!templates.size)return null;
        const key=[b.x,b.y,b.w,b.h].join(','),stamp=rec?.revision,stable=typeof img.src==='string'||Object.prototype.toString.call(img)==='[object ImageBitmap]';
        let cache=nxRankPixelCache.get(img);const old=cache?.get(key);
        if(old&&old.stamp===stamp&&old.templates===templates.size&&(stable||stamp!==undefined||now-old.at<250)){nxRankCalStats.pixelCacheHits++;return old.match;}
        if(!nxRankProbeAllowed(now))return null;
        const p=nxRankReadPixels(img,b,orig);if(!p)return null;
        const match=nxRankPixelMatch(nxRankSignature(p.data,p.w,p.h),templates);
        if(!cache){cache=new Map();nxRankPixelCache.set(img,cache);}if(cache.size>=64)cache.clear();
        cache.set(key,{stamp,templates:templates.size,at:now,match});if(match)nxRankCalStats.pixelMatches++;return match;
    }
    function nxRankFindCachedBadge(img,text,rec,orig,now){
        if(!text||!Number.isFinite(text.em)||text.em<=0||!img.width||!img.height||img.width*img.height>250000)return null;
        const templates=nxRankTemplates(orig,now);if(!templates.size)return null;
        const old=nxRankScanCache.get(img);if(old&&old.revision===rec.revision&&old.templates===templates.size)return old.box;
        if(!nxRankProbeAllowed(now))return null;
        const p=nxRankReadPixels(img,{x:0,y:0,w:img.width,h:img.height},orig,512);if(!p)return null;
        const em=text.em,cy=text.y+text.h/2,regions=[
            {x:Math.max(0,text.x-em*4.5),y:cy-em*2,w:Math.min(em*4.5,text.x)-em*.10,h:em*4},
            {x:text.x+text.w+em*.10,y:cy-em*2,w:Math.min(em*4.5,img.width-text.x-text.w)-em*.10,h:em*4}];
        let found=null;
        for(const r of regions){
            if(r.w<em*.3)continue;
            const sig=nxRankSignature(p.data,p.w,p.h,{x:r.x/p.sx,y:r.y/p.sy,w:r.w/p.sx,h:r.h/p.sy});
            const match=sig&&nxRankPixelMatch(sig,templates);if(!match)continue;
            const b={x:sig.box.x*p.sx,y:sig.box.y*p.sy,w:sig.box.w*p.sx,h:sig.box.h*p.sy,nativeId:match.id,paint:{alpha:match.alpha,variant:null,smoothing:true,quality:'high'}};
            if(!nxRankCalSample(b,text))continue;
            if(found){found=null;break;}found=b;
        }
        nxRankScanCache.set(img,{revision:rec.revision,templates:templates.size,box:found});if(found)nxRankCalStats.pixelMatches++;return found;
    }
    function nxRankSlotSide(slot,label){
        return label?(slot.x+slot.w/2<label.x+label.w/2?'left':'right'):nxRankCalValid(nxRankCal)?nxRankCal.side:NX_RANK_BASE.side;
    }
    function nxRankDest(img,args){
        const d=args.length===2?[...args,img.naturalWidth||img.width,img.naturalHeight||img.height]:args.length===4?args.slice():args.length===8?args.slice(4):null;
        return d&&d.every(Number.isFinite)&&d[2]>0&&d[3]>0?d:null;
    }
    function nxRankTextBox(ctx,label,x,y,maxWidth){
        const m=ctx.getTransform(),t=ctx.measureText(label),font=parseFloat(String(ctx.font).match(/\d+(?:\.\d+)?px/)?.[0]||'20');
        if(!Number.isFinite(t.width)||t.width<=0)return null;
        const width=Number.isFinite(maxWidth)&&maxWidth>0?Math.min(t.width,maxWidth):t.width,ratio=width/t.width;
        const left=Number.isFinite(t.actualBoundingBoxLeft)?x-t.actualBoundingBoxLeft*ratio:
            ctx.textAlign==='center'?x-width/2:ctx.textAlign==='right'||ctx.textAlign==='end'?x-width:x;
        const ascent=Number.isFinite(t.actualBoundingBoxAscent)?t.actualBoundingBoxAscent:font*.8;
        const descent=Number.isFinite(t.actualBoundingBoxDescent)?t.actualBoundingBoxDescent:font*.2;
        const b=hudBounds(m,left,y-ascent,width,Math.max(1,ascent+descent));return b?{...b,em:font*m.d}:null;
    }
    function nxRankScreenAnchor(p,canvas,now){
        const a=nxRankAnchors.get(p.id);
        if(nxRankFresh(a,canvas,now,120)&&a.frame===nxCommunityFrame)return a;
        const self=nxRankAnchors.get(myId),scale=nxRankFresh(self,canvas,now,350)?self.scale:Math.max(.05,canvas.height/850);
        return {x:canvas.width/2+(p.x-ownPosition.x)*scale,y:canvas.height/2+(p.y-ownPosition.y)*scale,scale,size:90};
    }
    function nxRankLabelForFrame(p,canvas,now){
        const l=nxRankLabels.get(p.id);
        if(!nxRankFresh(l,canvas,now,120)||l.globalId!==p.globalId)return null;
        const serverName=nxRankServerName(p);
        if(l.label!==nxRankName(p)&&!(l.inferred&&!serverName&&nxRankGuestName(l.label)))return null;
        if(l.frame===nxCommunityFrame)return l.box;
        // A rank may be drawn before its nickname. Reproject the last
        // confirmed nickname by this player's motion, not a neighbour's.
        const a=nxRankScreenAnchor(p,canvas,now),old=l.anchor;
        if(!old||Math.abs(a.scale/old.scale-1)>.15)return null;
        return {...l.box,x:l.box.x+a.x-old.x,y:l.box.y+a.y-old.y};
    }
    function nxRankRightScore(rank,label){
        const c=nxRankCalSample(rank,label);
        if(!c||c.side!=='right'||Math.abs(c.dy)>.65||c.gap>1.2)return Infinity;
        const g=nxRankCalValid(nxRankCal)&&nxRankCal.side==='right'?nxRankCal:NX_RANK_BASE;
        return Math.abs(c.gap-g.gap)+Math.abs(c.dy-g.dy)*2+
            .18*Math.abs(c.h-g.h)+.08*Math.abs(c.w-g.w);
    }
    function nxRankSelectWearer(box,canvas,now,label,kind){
        if(!box||!nxRankActive()||now-lastPlayerTick>1000)return null;
        const W=canvas.width,H=canvas.height,cx=box.x+box.w/2,cy=box.y+box.h/2;
        if(box.w<=0||box.h<=0||box.h>H*.09||box.w>W*.45||cx<0||cx>W||cy<0||cy>H)return null;
        const candidates=[];
        if(kind==='rank'){
            // Standalone badges have no name of their own. Never assign
            // them from body distance alone, even for the local player.
            for(const p of nxRankWearers()){
                const name=nxRankLabelForFrame(p,canvas,now);
                if(!name)continue;
                const d=nxRankRightScore(box,name);
                if(Number.isFinite(d))candidates.push({p,d});
            }
            candidates.sort((a,b)=>a.d-b.d);
            return candidates.length&&(!candidates[1]||candidates[1].d-candidates[0].d>.30)?candidates[0].p:null;
        }
        // A confirmed exact nickname identifies the wearer even if the
        // two body anchors overlap. Keep a spatial check to exclude HUD.
        const matches=nxRankWearers().filter(p=>label&&nxRankName(p)===label);
        for(const p of matches){
            const a=nxRankScreenAnchor(p,canvas,now),dx=(cx-a.x)/a.scale,dy=(cy-a.y)/a.scale;
            if(dy>12||dy<-165||Math.abs(dx)>(matches.length===1?100:68))continue;
            candidates.push({p,d:Math.hypot(dx,dy+65)});
        }
        candidates.sort((a,b)=>a.d-b.d);
        if(candidates.length)return !candidates[1]||candidates[1].d-candidates[0].d>18?candidates[0].p:null;
        // Guest names may be drawn before the server sends the name table.
        // Match only the game's generated guest format, using a tight
        // nameplate-to-body check. Known names and nearby ambiguous bodies
        // must never be overridden.
        if(!nxRankGuestName(label))return null;
        const spatial=[];
        for(const p of nxRankWearers()){
            const a=nxRankScreenAnchor(p,canvas,now);
            if(!Number.isFinite(a.scale)||a.scale<=0)continue;
            const dx=(cx-a.x)/a.scale,dy=(cy-a.y)/a.scale;
            if(Math.abs(dx)>55||dy<-125||dy>-18)continue;
            spatial.push({p,dx,dy,d:Math.hypot(dx,dy+65)});
        }
        spatial.sort((a,b)=>a.d-b.d);
        const first=spatial[0],second=spatial[1];
        if(!first||Math.abs(first.dx)>24||first.dy<-105||first.dy>-30||second&&second.d-first.d<=22||nxRankServerName(first.p))return null;
        return first.p;
    }
    function nxRankRememberLabel(ctx,label,box){
        if(!box||!label)return null;
        const now=performance.now(),p=nxRankSelectWearer(box,ctx.canvas,now,label,'name');
        if(p){
            nxRankCalStats.nameLabels++;
            nxRankLabels.set(p.id,{label,box,globalId:p.globalId,inferred:label!==nxRankName(p),anchor:nxRankScreenAnchor(p,ctx.canvas,now),at:now,life:creatorLife,canvas:ctx.canvas,frame:nxCommunityFrame});
            nxRankCalPair(p,ctx.canvas,now);
        }
        return p;
    }
    // Preserve native crown art. Confirmed clan owners reserve the usual
    // right-hand crown slot even if the image is cached or drawn later.
    let nxRankCrownFrame=-1,nxRankCrownBoxes=[];
    const nxRankCrownByPlayer=new Map();
    function nxRankCrownAsset(src){
        if(typeof src!=='string')return false;
        // Only same-game URLs or relative game asset paths.
        if(/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)&&! /^(?:https?:)?\/\/(?:[a-z0-9-]+\.)*sploop\.io(?::\d+)?\//i.test(src))return false;
        const file=src.split(/[?#]/)[0].split('/').pop();
        return /^(?:(?:clan|team|leader|king)[_-])?crown(?:[_-](?:icon|small|leader|clan))?\.(?:png|webp|svg|jpg|gif)$/i.test(file)||
            /^(?:clan|team)[_-](?:owner|leader)(?:[_-]icon)?\.(?:png|webp|svg)$/i.test(file);
    }
    function nxRankCrownNear(box,label){
        if(!box||!label||![box.x,box.y,box.w,box.h,label.x,label.y,label.w,label.h].every(Number.isFinite)||box.w<=0||box.h<=0||label.h<=0||label.w<=0)return false;
        const em=Number.isFinite(label.em)&&label.em>0?label.em:label.h;
        const cx=box.x+box.w/2,cy=box.y+box.h/2,lcy=label.y+label.h/2;
        return box.w<=3*em&&box.h<=3*em&&Math.abs(cy-lcy)<=1.25*em&&
            (Math.abs(cx-label.x)<=3*em||Math.abs(cx-label.x-label.w)<=3*em);
    }
    function nxRankBoxesOverlap(a,b,gap=0){
        return !!(a&&b&&a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y);
    }
    function nxRankCrownRemember(box,canvas,now){
        if(!box||!nxRankActive()||canvas?.id!=='game-canvas')return;
        if(nxRankCrownFrame!==nxCommunityFrame){nxRankCrownFrame=nxCommunityFrame;nxRankCrownBoxes=[];}
        if(nxRankCrownBoxes.length<128)nxRankCrownBoxes.push(box);
        const matches=nxRankWearers().map(p=>({p,label:nxRankLabelForFrame(p,canvas,now)})).filter(x=>nxRankCrownNear(box,x.label));
        if(matches.length===1){
            const {p,label}=matches[0];
            nxRankCrownByPlayer.set(p.id,{box,label,globalId:p.globalId,canvas,life:creatorLife,frame:nxCommunityFrame,at:now});
        }
    }
    function nxRankCrowns(p,label,canvas,now){
        const boxes=nxRankCrownFrame===nxCommunityFrame?nxRankCrownBoxes.filter(b=>nxRankCrownNear(b,label)):[];
        const last=nxRankCrownByPlayer.get(p.id);
        if(!boxes.length&&nxRankFresh(last,canvas,now,120)&&last.globalId===p.globalId&&nxCommunityFrame-last.frame>=0&&nxCommunityFrame-last.frame<=1){
            const scale=(label.em||label.h)/(last.label.em||last.label.h);
            if(Number.isFinite(scale)&&Math.abs(scale-1)<.15){
                const b={x:label.x+(last.box.x-last.label.x)*scale,y:label.y+(last.box.y-last.label.y)*scale,w:last.box.w*scale,h:last.box.h*scale};
                if(nxRankCrownNear(b,label))boxes.push(b);
            }
        }
        return boxes;
    }
    // Native order: nickname, rank, crown. Reserve the rank slot first
    // and translate only the crown, never flip the leader's rank to the left.
    const nxRankRenderedFits=new Map(),nxRankCrownCopies=new WeakMap();
    function nxRankLeaderFit(fit,label,leader){
        if(!fit||!label||!leader)return fit;
        const em=Number.isFinite(label.em)&&label.em>0?label.em:label.h;
        if(!Number.isFinite(em)||em<=0)return fit;
        const geometry=nxRankCalValid(nxRankCal)?nxRankCal:NX_RANK_BASE;
        return {...fit,x:label.x+label.w+em*geometry.gap};
    }
    function nxRankCrownAfter(crown,rank,label){
        if(!crown||!rank||!label)return crown;
        const em=Number.isFinite(label.em)&&label.em>0?label.em:label.h;
        if(!Number.isFinite(em)||em<=0)return crown;
        const gap=Math.max(1,em*.24);
        return {...crown,x:Math.max(crown.x,rank.x+rank.w+gap)};
    }
    function nxRankSafeFit(fit,p,label,canvas,now){
        return p&&label?nxRankLeaderFit(fit,label,nxRankIsClanOwner(p,ws)||nxRankCrowns(p,label,canvas,now).length>0):fit;
    }
    function nxRankRememberFit(p,fit,canvas,now){
        if(fit)nxRankRenderedFits.set(p.id,{fit,canvas,at:now,life:creatorLife,frame:nxCommunityFrame,globalId:p.globalId});
    }
    function nxRankCrownFit(ctx,box,now){
        const matches=nxRankWearers().map(p=>({p,label:nxRankLabelForFrame(p,ctx.canvas,now)})).filter(x=>nxRankCrownNear(box,x.label));
        // A crown must not be assigned to a neighbouring player by distance alone.
        const owners=matches.filter(x=>nxRankIsClanOwner(x.p,ws));
        const match=owners.length===1?owners[0]:matches.length===1?matches[0]:null;
        if(!match)return box;
        const {p,label}=match,id=nxRankForPlayer(p,myId,cfg.visualRank,nexusPeers,now,nxRankSharing());
        if(id<0)return box;
        const native=nxRankRaw.get(p.id);
        if(nxRankFresh(native,ctx.canvas,now,120)&&native.nativeId===id)return box;
        const drawn=nxRankRenderedFits.get(p.id);
        if(nxRankFresh(drawn,ctx.canvas,now,120)&&drawn.frame===nxCommunityFrame&&drawn.globalId===p.globalId)return nxRankCrownAfter(box,drawn.fit,label);
        // The native crown may precede the name/rank in the draw order.
        const raw=nxRankWorldImage(id,nxRankFallbackPaint(ctx).variant);
        if(!raw)return box;
        const fit=nxRankFallbackFit(raw,label,nxRankCal,'right');
        return nxRankCrownAfter(box,fit,label);
    }
    function nxRankCachedCrownPlan(ctx,img,args,rec,orig,label,fit,canvas=img,rankBox=null){
        if(!fit||!label||!rec?.crowns?.length)return null;
        const transform=ctx.getTransform(),moves=[];
        for(const c of rec.crowns){
            if(!c||c.x<0||c.y<0||c.x+c.w>img.width+.01||c.y+c.h>img.height+.01||
                rec.draws.some(d=>nxRankBoxesOverlap(c,d.rankBox))||rankBox&&nxRankBoxesOverlap(c,rankBox))continue;
            const world=nxRankMapBox(c,img,args,transform);
            if(!nxRankCrownNear(world,label))continue;
            const moved=nxRankCrownAfter(world,fit,label);
            if(moved.x-world.x>.01)moves.push({source:c,box:moved});
        }
        if(!moves.length)return null;
        // The original cached sprite is untouched. Remove only the confirmed
        // crown rectangle on a separate copy; redraw its exact native pixels.
        const key=moves.map(({source:b})=>[b.x,b.y,b.w,b.h].join(',')).join(';');
        let copy=nxRankCrownCopies.get(canvas);
        if(copy?.revision!==rec.revision||copy?.key!==key){
            try{
                const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
                const out=c.getContext('2d');if(!out)return null;
                orig.drawImage.call(out,canvas,0,0);
                for(const {source:b} of moves)orig.clearRect.call(out,Math.floor(b.x),Math.floor(b.y),Math.ceil(b.x+b.w)-Math.floor(b.x),Math.ceil(b.y+b.h)-Math.floor(b.y));
                copy={revision:rec.revision,key,canvas:c};nxRankCrownCopies.set(canvas,copy);
            }catch{return null;}
        }
        return {canvas:copy.canvas,source:img,moves};
    }
    function nxRankDrawCachedCrowns(ctx,plan,orig){
        if(!plan)return;
        ctx.save();try{
            ctx.setTransform(1,0,0,1,0,0);
            for(const {source:s,box:b} of plan.moves)orig.drawImage.call(ctx,plan.source,s.x,s.y,s.w,s.h,b.x,b.y,b.w,b.h);
        }finally{ctx.restore();}
    }
    // Draw the fallback on the very same native nameplate pass. Never use a
    // DOM overlay: it sits above scene dimming, tinting and canvas effects.
    // Each original badge has its own aspect ratio. Keep the entire PNG;
    // never transfer the crop coordinates of one badge onto a different badge.
    function nxRankFit(image,box,mode='contain'){
        const iw=image?.naturalWidth||image?.width,ih=image?.naturalHeight||image?.height;
        if(!box||![iw,ih,box.x,box.y,box.w,box.h].every(Number.isFinite)||iw<=0||ih<=0||box.w<=0||box.h<=0)return null;
        const scale=mode==='left'||mode==='right'?box.h/ih:Math.min(box.w/iw,box.h/ih);
        const w=iw*scale,h=ih*scale;
        return {x:mode==='right'?box.x:mode==='left'?box.x+box.w-w:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2,w,h};
    }
    function nxRankFallbackFit(image,label,cal,side){
        const geometry=nxRankCalValid(cal)?cal:NX_RANK_BASE;
        const which=side==='left'?'left':'right';
        return nxRankFit(image,nxRankCalBox(label,geometry,which),which);
    }
    function nxRankFallbackPlan(ctx,p,box,draw){
        if(!p||!box||typeof draw!=='function'||ctx.canvas?.id!=='game-canvas'||!nxRankActive())return null;
        const now=performance.now(),id=nxRankForPlayer(p,myId,cfg.visualRank,nexusPeers,now,nxRankSharing());
        const native=nxRankNative.get(p.id);
        if(id<0||nxRankFresh(native,ctx.canvas,now,120)&&nxCommunityFrame-native.frame>=0&&nxCommunityFrame-native.frame<=2)return null;
        const paint=nxRankFallbackPaint(ctx),raw=nxRankWorldImage(id,paint.variant);if(!raw)return null;
        const image=nxRankStyledImage(raw,draw);
        const b=nxRankSafeFit(nxRankFallbackFit(image,box,nxRankCal,cfg.rankFallbackSide),p,box,ctx.canvas,now);
        if(!b||
           b.x+b.w<0||b.y+b.h<0||b.x>ctx.canvas.width||b.y>ctx.canvas.height)return null;
        return {image,fit:b,paint,now};
    }
    function nxRankDrawFallback(ctx,p,box,draw,plan=nxRankFallbackPlan(ctx,p,box,draw)){
        if(!plan)return false;
        const {image,fit:b,paint,now}=plan;
        // The preprocessed badge retains its original alpha and interior.
        // Preserve the game's current scene composition.
        ctx.save();
        try{
            ctx.setTransform(1,0,0,1,0,0);
            nxRankApplyPaint(ctx,paint,'absolute');
            draw.call(ctx,image,b.x,b.y,b.w,b.h);
            nxRankRememberFit(p,b,ctx.canvas,now);
            nxRankCalStats.canvasFallbackDraws++;return true;
        }catch{nxRankCalStats.canvasFallbackErrors++;return false;}
        finally{ctx.restore();}
    }
    function nxRankMarkNative(p,canvas,now){
        nxRankNative.set(p.id,{canvas,at:now,life:creatorLife,frame:nxCommunityFrame});
    }
    function nxRankNativeDraw(ctx,img,args,orig,rec){
        if(!nxRankActive()||ctx.canvas?.id!=='game-canvas'||!img)return null;
        const d=nxRankDest(img,args),b=d&&hudBounds(ctx.getTransform(),...d),now=performance.now();
        if(!b)return null;
        const source=img.currentSrc||img.src||nxHatSource(img),variant=nxRankVariant(source);
        if(nxRankCrownAsset(source)){
            nxRankCrownRemember(b,ctx.canvas,now);
            const moved=nxRankCrownFit(ctx,b,now),dx=(moved.x-b.x)/ctx.getTransform().a;
            if(dx>.01){
                const next=args.slice(),i=args.length===8?4:0;next[i]+=dx;
                return {crown:true,image:img,args:next};
            }
            return null;
        }
        let nativeId=nxRankAssetId(source),bakedAlpha=1;
        if(nativeId<0){
            if(b.w/b.h<.2||b.w/b.h>5||b.h>ctx.canvas.height*.08||b.w>ctx.canvas.width*.13||rec?.draws?.length)return null;
            const close=nxRankWearers().some(p=>{const l=nxRankLabelForFrame(p,ctx.canvas,now);return l&&Number.isFinite(nxRankRightScore(b,l));});
            const match=close&&nxRankRecognize(img,args,orig,rec,now);if(!match)return null;
            nativeId=match.id;bakedAlpha=nxRankAlpha(match.alpha);
        }
        nxRankCalStats.nativeAssets++;
        const p=nxRankSelectWearer(b,ctx.canvas,now,'','rank');if(!p)return null;
        nxRankRaw.set(p.id,{box:b,nativeId,canvas:ctx.canvas,at:now,life:creatorLife,frame:nxCommunityFrame});nxRankCalPair(p,ctx.canvas,now);
        nxRankMarkNative(p,ctx.canvas,now);
        nxRankLearnPaint(nxRankPaintRead(ctx,variant,bakedAlpha));
        const id=nxRankForPlayer(p,myId,cfg.visualRank,nexusPeers,now,nxRankSharing());if(id<0||id===nativeId)return null;
        const raw=nxRankWorldImage(id,variant);if(!raw)return null;
        const image=nxRankStyledImage(raw,orig.drawImage);
        const label=nxRankLabelForFrame(p,ctx.canvas,now),side=nxRankSlotSide(b,label);
        const fit=nxRankFit(image,{x:d[0],y:d[1],w:d[2],h:d[3]},side);if(!fit)return null;
        const transform=ctx.getTransform(),world=hudBounds(transform,fit.x,fit.y,fit.w,fit.h);
        const safe=nxRankSafeFit(world,p,label,ctx.canvas,now);
        if(safe&&world&&safe.x!==world.x)fit.x+=(safe.x-world.x)/transform.a;
        nxRankRememberFit(p,safe,ctx.canvas,now);
        nxRankCalStats.nativeReplacements++;return {image,args:[fit.x,fit.y,fit.w,fit.h],bakedAlpha};
    }
    function nxRankDrawNativeReplacement(ctx,rank,orig){
        if(rank.crown)return orig.drawImage.call(ctx,rank.image,...rank.args);
        ctx.save();
        try{
            const alpha=nxRankWorldAlpha(ctx.globalAlpha,nxRankAlpha(ctx.globalAlpha)*nxRankAlpha(rank.bakedAlpha));
            nxRankApplyPaint(ctx,{alpha,smoothing:true,quality:'high'},'absolute');
            return orig.drawImage.call(ctx,rank.image,...rank.args);
        }finally{ctx.restore();}
    }
    function nxRankMapBox(b,img,args,m){
        if(!b||args.length===8)return null;
        const d=nxRankDest(img,args);if(!d||!img.width||!img.height)return null;
        const sx=d[2]/img.width,sy=d[3]/img.height;
        const mapped=hudBounds(m,d[0]+b.x*sx,d[1]+b.y*sy,b.w*sx,b.h*sy);return mapped?{...mapped,...(Number.isFinite(b.em)&&b.em>0?{em:b.em*sy*m.d}:{})}:null;
    }
    function nxRankCached(ctx,img,args,rec,orig){
        if(!nxRankActive()||!rec?.draws?.length||rec.w!==img.width||rec.h!==img.height||args.length===8)return null;
        const label=String(rec.draws[0].text).trim();if(!label||rec.draws.some(d=>String(d.text).trim()!==label))return null;
        const text=rec.draws.find(d=>d.rankBox)?.rankBox||(!rec.mixed?{x:0,y:0,w:img.width,h:img.height}:null);
        const box=nxRankMapBox(text,img,args,ctx.getTransform()),p=nxRankRememberLabel(ctx,label,box);if(!p)return null;
        const now=performance.now();
        for(const crown of rec.crowns||[]){const world=nxRankMapBox(crown,img,args,ctx.getTransform());if(world)nxRankCrownRemember(world,ctx.canvas,now);}
        const b=rec.ranks?.length===1?rec.ranks[0]:nxRankFindCachedBadge(img,text,rec,orig,now);
        const fallback=()=>{
            const plan=nxRankFallbackPlan(ctx,p,box,orig.drawImage);
            const crownPlan=plan&&nxRankCachedCrownPlan(ctx,img,args,rec,orig,box,plan.fit);
            return {fallback:true,p,box,plan,crownPlan};
        };
        if(!b)return fallback();
        // Never erase a rectangle containing a native crown, including a mistaken pixel match.
        if((rec.crowns||[]).some(c=>nxRankBoxesOverlap(b,c)))return fallback();
        if(!text||b.x<0||b.y<0||b.x+b.w>img.width+.01||b.y+b.h>img.height+.01||
           b.x<text.x+text.w&&b.x+b.w>text.x&&b.y<text.y+text.h&&b.y+b.h>text.y)return null;
        const nativeBox=nxRankMapBox(b,img,args,ctx.getTransform());if(!nativeBox)return null;
        nxRankCalStats.cachedRankPairs++;nxRankCalObserve(nativeBox,box,now);nxRankMarkNative(p,ctx.canvas,now);
        const paint=b.paint||{alpha:NX_RANK_FALLBACK_ALPHA,variant:null,smoothing:true,quality:'high'};
        nxRankLearnPaint({...paint,alpha:nxRankAlpha(ctx.globalAlpha)*nxRankAlpha(paint.alpha)});
        const id=nxRankForPlayer(p,myId,cfg.visualRank,nexusPeers,now,nxRankSharing());if(id<0||id===b.nativeId)return null;
        const raw=nxRankWorldImage(id,paint.variant);if(!raw)return null;
        const image=nxRankStyledImage(raw,orig.drawImage);
        const fit=nxRankSafeFit(nxRankFit(image,nativeBox,nxRankSlotSide(nativeBox,box)),p,box,ctx.canvas,now);if(!fit)return null;
        const key=[b.x,b.y,b.w,b.h].join(',');let cached=nxRankCopies.get(img);
        if(cached?.revision!==rec.revision||cached?.key!==key){
            try{
                const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const out=c.getContext('2d');if(!out)return null;
                orig.drawImage.call(out,img,0,0);orig.clearRect.call(out,Math.floor(b.x),Math.floor(b.y),Math.ceil(b.x+b.w)-Math.floor(b.x),Math.ceil(b.y+b.h)-Math.floor(b.y));
                cached={revision:rec.revision,key,canvas:c};nxRankCopies.set(img,cached);
            }catch{return null;}
        }
        // Remove the native badge only from a copy, then draw the replacement
        // in world coordinates, allowing wider ranks beyond the old slot.
        const crownPlan=nxRankCachedCrownPlan(ctx,img,args,rec,orig,box,fit,cached.canvas,b);
        nxRankRememberFit(p,fit,ctx.canvas,now);
        return {replacement:true,canvas:crownPlan?.canvas||cached.canvas,image,fit,paint,crownPlan};
    }
    function nxRankDrawCachedReplacement(ctx,rank,orig,args){
        const result=orig.drawImage.call(ctx,rank.canvas,...args),b=rank.fit;
        ctx.save();try{
            ctx.setTransform(1,0,0,1,0,0);
            const alpha=nxRankWorldAlpha(ctx.globalAlpha,nxRankAlpha(ctx.globalAlpha)*nxRankAlpha(rank.paint?.alpha));
            nxRankApplyPaint(ctx,{alpha,smoothing:true,quality:'high'},'absolute');
            orig.drawImage.call(ctx,rank.image,b.x,b.y,b.w,b.h);nxRankCalStats.cachedReplacements++;
        }
        catch{nxRankCalStats.canvasFallbackErrors++;}finally{ctx.restore();}
        nxRankDrawCachedCrowns(ctx,rank.crownPlan,orig);
        return result;
    }
    function nxRankClear(){
        nxRankAnchors.clear();nxRankLabels.clear();nxRankNative.clear();nxRankRaw.clear();nxRankCalPending=[];nxRankObservedPaint=null;
        nxRankCrownByPlayer.clear();nxRankRenderedFits.clear();nxRankCrownBoxes=[];nxRankCrownFrame=-1;
    }
    function nxRankRender(){
        const canvas=get('game-canvas'),now=performance.now();nxRankCalFlush(canvas,now);
        for(const map of [nxRankAnchors,nxRankLabels,nxRankNative,nxRankRaw,nxRankCrownByPlayer,nxRankRenderedFits])for(const [id,a] of map)if(now-a.at>1000||a.life!==creatorLife)map.delete(id);
    }
    function nxRankSchedule(){
        nxRankPreload();if(nxRankRaf||document.hidden)return;
        nxRankRaf=requestAnimationFrame(()=>{nxRankRaf=0;nxRankRender();if(alive)nxRankSchedule();});
    }
    function nxRankPanel(){
        const section=document.createElement('section'),card=document.createElement('div');card.className='aio-appearance-card';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='Visual rank';
        const label=document.createElement('label');label.className='aio-row';label.textContent='Fake rank';
        const select=document.createElement('select');select.className='aio-bind';select.id='nx-visual-rank';select.style.cssText='max-width:60%;min-height:44px;background:#293e4d;color:#e3e9ec';
        for(const [id,name] of [[-1,'Off'],...nxRankNames.map((name,id)=>[id,name])]){
            const option=document.createElement('option');option.value=String(id);option.textContent=id<0||id===NX_RANK_GOLD_SKULL?name:id===19?'#19 · Rank 19':'#'+id+' '+name;select.append(option);
        }
        const preview=document.createElement('div');preview.style.cssText='display:flex;align-items:center;justify-content:center;gap:8px;min-height:64px;color:#e3e9ec';
        const img=document.createElement('img');img.style.cssText='max-width:88px;height:44px;object-fit:contain';img.alt='';const text=document.createElement('strong');preview.append(img,text);
        const note=document.createElement('p');note.style.cssText='font:11px/1.45 system-ui;color:#aab8bf;margin:5px 3px 9px';note.textContent='Displays a cosmetic badge in the native rank slot when recognized; otherwise uses built-in geometry from the first launch, optionally refined from real ranks even with Fake rank Off. Other updated NEXUS users in your room can see it when both have NEXUS Peers enabled. The real account rank never changes.';
        function update(){const id=nxRankId(cfg.visualRank);select.value=String(id);img.hidden=id<0;if(id>=0){img.src=nxRankUrl(id);img.alt=nxRankNames[id];text.textContent=nxRankNames[id];}else{img.removeAttribute('src');text.textContent='Disabled';}}
        img.addEventListener('error',()=>{const id=nxRankId(cfg.visualRank);if(id>=0){img.hidden=true;text.textContent=nxRankNames[id]+' · image unavailable';}});
        select.nxRefreshGlobal=update;
        select.addEventListener('change',()=>{cfg.visualRank=nxRankId(Number(select.value));save();update();nxRankSchedule();peerTick();});
        const cal=document.createElement('div');cal.className='aio-appearance-card';
        const ct=document.createElement('div');ct.className='aio-appearance-title';ct.textContent='Rank calibration';
        const status=document.createElement('p');status.id='nx-rank-cal-status';status.style.cssText='font:12px/1.45 system-ui;color:#aab8bf';
        const sideRow=document.createElement('label');sideRow.className='aio-row';sideRow.textContent='Fallback side';
        const side=document.createElement('select');side.className='aio-bind';
        for(const [v,t] of [['auto','Auto (right)'],['right','Right'],['left','Left']]){const o=document.createElement('option');o.value=v;o.textContent=t;side.append(o);}
        side.dataset.nxRankSide='1';side.value=['left','right'].includes(cfg.rankFallbackSide)?cfg.rankFallbackSide:'auto';
        side.addEventListener('change',()=>{cfg.rankFallbackSide=side.value;save();nxRankSchedule();});sideRow.append(side);
        const row=document.createElement('div');row.className='aio-row';row.style.flexWrap='wrap';
        const reset=document.createElement('button');reset.type='button';reset.className='aio-bind';reset.textContent='Restore defaults';reset.addEventListener('click',()=>{nxRankCalReset();nxRankSchedule();nxRankCalStatus();});
        const copy=document.createElement('button');copy.type='button';copy.className='aio-bind';copy.textContent='Copy measurements';
        const report=document.createElement('textarea');report.readOnly=true;report.hidden=true;report.rows=5;report.style.cssText='width:100%;box-sizing:border-box;user-select:text;-webkit-user-select:text';
        copy.addEventListener('click',async()=>{const data=JSON.stringify(nxRankCalReport(),null,2);report.value=data;report.hidden=false;try{await navigator.clipboard.writeText(data);copy.textContent='Copied';nxRankCalMessage='Diagnostic copied.';}catch{report.focus();report.select();nxRankCalMessage='Select and copy the diagnostic text below.';}nxRankCalStatus();});
        row.append(reset,copy);cal.append(ct,status,sideRow,row,report);
        label.append(select);card.append(title,label,preview,note);section.append(card,cal);update();queueMicrotask(nxRankCalStatus);collapseGroup(section,'Rank');return section;
    }

    function setupCanvasTheme(){
        const proto=window.CanvasRenderingContext2D?.prototype;
        if(!proto||proto.__nxSlateInstalled)return;
        Object.defineProperty(proto,'__nxSlateInstalled',{value:true});
        const orig={};
        const nativeCosmeticRotate=proto.rotate;
        for(const name of ['clearRect','beginPath','rect','roundRect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','arcTo','arc','ellipse','closePath','fill','stroke','fillRect','strokeRect','drawImage','fillText','strokeText'])if(typeof proto[name]==='function')orig[name]=proto[name];
        const paths=new WeakMap(), frames=new WeakMap(), assets=new WeakMap(), pathObjects=new WeakMap(),nxTooltipRegions=new WeakMap();
        const spriteRecords=new WeakMap(), spriteCopies=new WeakMap(), nameplateBitmaps=new WeakMap();
        let spriteSerial=0;
        const previousBitmap=window.createImageBitmap;
        if(typeof previousBitmap==='function')window.createImageBitmap=function(source,...args){
            const result=Reflect.apply(previousBitmap,this,[source,...args]);
            const rec=spriteRecords.get(source)||nameplateBitmaps.get(source);
            if(!rec||!rec.draws.length||rec.draws.some(d=>d.text!==rec.draws[0].text)||args.length>0&&!(args.length===1&&typeof args[0]==='object'&&!args[0]?.resizeWidth&&!args[0]?.resizeHeight))return result;
            if(rec.mixed&&!rec.ranks?.length&&!rec.crowns?.length)return result;
            const snapshot={...rec,draws:rec.draws.map(d=>({...d})),ranks:rec.ranks?.map(b=>({...b})),crowns:rec.crowns?.map(b=>({...b}))};
            return result.then(bitmap=>{if(bitmap.width===rec.w&&bitmap.height===rec.h)nameplateBitmaps.set(bitmap,snapshot);return bitmap;});
        };
        function smallSource(c){return c&&c.id!=='game-canvas'&&c.width>0&&c.height>0&&c.width<=1600&&c.height<=500&&c.width*c.height<=250000;}
        function spriteRecord(ctx){
            const c=ctx.canvas;if(!smallSource(c))return null;
            let rec=spriteRecords.get(c);
            if(!rec||rec.w!==c.width||rec.h!==c.height){rec={w:c.width,h:c.height,revision:++spriteSerial,draws:[],mixed:false};spriteRecords.set(c,rec);}
            return rec;
        }
        function markSprite(ctx){const rec=spriteRecord(ctx);if(rec){rec.mixed=true;rec.revision=++spriteSerial;}}
        function nxRankCacheAsset(ctx,img,args){
            if(!smallSource(ctx.canvas)||!img)return;
            const source=img.currentSrc||img.src||nxHatSource(img),nativeId=nxRankAssetId(source);
            const crown=nxRankCrownAsset(source);
            if(nativeId<0&&!crown)return;
            const rec=spriteRecord(ctx),d=nxRankDest(img,args),b=d&&hudBounds(ctx.getTransform(),...d);
            if(rec&&b){
                if(crown){rec.crowns??=[];if(rec.crowns.length<8)rec.crowns.push(b);}
                else{rec.ranks??=[];if(rec.ranks.length<2)rec.ranks.push({...b,nativeId,paint:nxRankPaintRead(ctx,nxRankVariant(source))});}
            }
        }
        function nxRankOffscreenTracking(){
            const p=window.OffscreenCanvasRenderingContext2D?.prototype,cp=window.OffscreenCanvas?.prototype;
            if(!p||p===proto||p.__nxRankTracked)return;
            Object.defineProperty(p,'__nxRankTracked',{value:true});
            const wrap=(name,before)=>{const f=p[name];if(typeof f==='function')p[name]=function(...args){try{before(this,args);}catch{}return Reflect.apply(f,this,args);};};
            wrap('drawImage',(ctx,[img,...args])=>{markSprite(ctx);if(nxRankAssetId(img?.currentSrc||img?.src)>=0)nxRankCalStats.offscreenRankAssets++;nxRankCacheAsset(ctx,img,args);});
            for(const name of ['fillText','strokeText'])wrap(name,(ctx,[label,x,y,...rest])=>recordText(ctx,name,label,x,y,rest));
            wrap('clearRect',(ctx,[x,y,w,h])=>{const c=ctx.canvas;if(x<=0&&y<=0&&x+w>=c.width&&y+h>=c.height)spriteRecords.delete(c);else markSprite(ctx);});
            for(const name of ['fill','stroke','fillRect','strokeRect','putImageData'])wrap(name,ctx=>markSprite(ctx));
            const transfer=cp?.transferToImageBitmap;
            if(typeof transfer==='function')cp.transferToImageBitmap=function(...args){
                const rec=spriteRecords.get(this),bitmap=Reflect.apply(transfer,this,args);
                if(rec&&rec.draws.length&&rec.w===bitmap.width&&rec.h===bitmap.height)nameplateBitmaps.set(bitmap,{...rec,draws:rec.draws.map(d=>({...d})),ranks:rec.ranks?.map(b=>({...b})),crowns:rec.crowns?.map(b=>({...b}))});
                spriteRecords.delete(this);return bitmap;
            };
        }
        function recordText(ctx,name,text,x,y,rest){
            const rec=spriteRecord(ctx);if(!rec)return;
            rec.revision=++spriteSerial;
            if(rec.draws.length>=24){rec.mixed=true;return;}
            const font=ctx.font,transform=ctx.getTransform();
            if(typeof text!=='string'&&typeof text!=='number'){rec.mixed=true;return;}
            rec.draws.push({name,text:String(text),x,y,rest,font,transform,rankBox:nxRankTextBox(ctx,String(text),x,y,rest[0]),align:ctx.textAlign,baseline:ctx.textBaseline,fill:ctx.fillStyle,stroke:ctx.strokeStyle,width:ctx.lineWidth,alpha:ctx.globalAlpha,direction:ctx.direction,join:ctx.lineJoin});
        }
        nxRankOffscreenTracking();
        const active=ctx=>{
            if(!cfg.gameTheme||!hudPlaying||ctx.canvas?.id!=='game-canvas')return false;
            hudStats.calls++;
            if(hudStats.canvases.size<8)hudStats.canvases.add(ctx.canvas.id+': '+ctx.canvas.width+'x'+ctx.canvas.height);
            return true;
        };
        const frame=ctx=>{
            let value=frames.get(ctx);
            if(!value){value={regions:[]};frames.set(ctx,value);}
            return value;
        };
        const box=(ctx,x,y,w,h)=>hudBounds(ctx.getTransform(),x,y,w,h);
        let hoverRect=null,hoverRectAt=-Infinity;
        function currentHover(ctx){
            if(!hudHover)return null;
            const now=performance.now(),canvas=ctx.canvas;
            if(!hoverRect||now-hoverRectAt>250||hoverRect.canvas!==canvas){
                const rect=canvas.getBoundingClientRect();
                hoverRect={canvas,left:rect.left,top:rect.top,width:rect.width,height:rect.height};hoverRectAt=now;
            }
            if(!hoverRect.width||!hoverRect.height)return null;
            return {x:(hudHover.x-hoverRect.left)*canvas.width/hoverRect.width,y:(hudHover.y-hoverRect.top)*canvas.height/hoverRect.height};
        }
        function nativeTooltipPaint(ctx,name,args,b){
            const key='fillStyle',old=ctx[key];
            if(!nativeTooltipColor(old)||!tooltipDrawCandidate(b,ctx.canvas.width,ctx.canvas.height,currentHover(ctx)))return false;
            try{
                ctx[key]='#29333b';
                if(b)remember(ctx,'tooltip',b);
                orig[name].apply(ctx,args);hudStats.nativeTooltipPaints=(hudStats.nativeTooltipPaints||0)+1;
            }finally{ctx[key]=old;}
            return true;
        }
        const zoneFor=(ctx,b)=>hudZone(b,ctx.canvas.width,ctx.canvas.height);
        const remember=(ctx,z,b)=>{
            if(z==='leaderboard'||z==='minimap'||z==='resource'||z==='toolbar'||z==='slot'||z==='xp'||z==='upgrade'||z==='tooltip'||z==='mapCell'||z==='notice'){
                const regions=frame(ctx).regions;
                if(regions.length<64)regions.push({zone:z,...b});
            }
        };
        const paint=(ctx,name,args,z,b)=>{
            const key=name==='stroke'||name==='strokeRect'?'strokeStyle':'fillStyle';
            const old=ctx[key], replacement=hudPaint(z,old,key==='strokeStyle');
            if(hudStats.styles.size<36&&typeof old==='string')hudStats.styles.add(z+': '+old);
            hudStats.zones[z]=(hudStats.zones[z]||0)+1;
            if(!replacement){if(hudStats.unmatched.size<40&&typeof old==='string')hudStats.unmatched.add(z+': '+old);return orig[name].apply(ctx,args);}
            hudStats.rectangles++;
            if(key==='fillStyle'||z==='xp')remember(ctx,z,b);
            const alpha=ctx.globalAlpha;
            try{
                ctx[key]=replacement;
                // The native HUD is often drawn using a separate opacity value.
                // Keep it readable while respecting fades.
                if(alpha>=.2&&alpha<.7)ctx.globalAlpha=Math.min(1,alpha+.22);
                return orig[name].apply(ctx,args);
            }finally{ctx[key]=old;ctx.globalAlpha=alpha;}
        };
        const originalPut=proto.putImageData;
        if(typeof originalPut==='function')proto.putImageData=function(...args){markSprite(this);return originalPut.apply(this,args);};
        const nativeGetContext=window.HTMLCanvasElement?.prototype?.getContext;
        if(nativeGetContext)window.HTMLCanvasElement.prototype.getContext=function(type,...args){
            const result=nativeGetContext.call(this,type,...args);
            if(this.id==='game-canvas'&&result)hudStats.contexts.add(String(type));
            return result;
        };
        if(orig.clearRect)proto.clearRect=function(...args){
            const c=this.canvas;if(c?.id==='game-canvas'){nxCommunityFrame++;nxAiBodyPending.clear();nxShopClear();}if(smallSource(c)){
                const [x,y,w,h]=args;
                if(x<=0&&y<=0&&x+w>=c.width&&y+h>=c.height)spriteRecords.delete(c);else markSprite(this);
            }
            if(c?.id==='game-canvas')nxTooltipRegions.delete(this);
            if(active(this))frames.delete(this);
            return orig.clearRect.apply(this,args);
        };
        if(orig.beginPath)proto.beginPath=function(...args){
            if(active(this)||(this.canvas?.id==='game-canvas'&&nxHudLanguage()!=='en'))paths.set(this,newPath());
            else paths.delete(this);
            return orig.beginPath.apply(this,args);
        };
        // Record geometry of native Path2D shapes as well as direct canvas paths.
        // Never substitute Path2D objects or change the native path itself.
        const newPath=()=>({points:[],lines:0,rect:null,invalid:false,moves:0,arcs:0});
        function recordPath(p,name,args){
            if(!p||p.invalid)return;
            if(name==='rect'||name==='roundRect'){
                if(p.points.length||p.rect||!args.slice(0,4).every(Number.isFinite))p.invalid=true;
                else p.rect=args.slice(0,4);
                return;
            }
            if(name==='closePath')return;
            if(p.rect||p.points.length>40){p.invalid=true;return;}
            if(name==='ellipse'||name==='addPath'){p.invalid=true;return;}
            if(name==='arc'){
                const [x,y,r,start,end,ccw]=args;
                if(![x,y,r,start,end].every(Number.isFinite)||r<0){p.invalid=true;return;}
                let span=ccw?start-end:end-start;
                if(Math.abs(end-start)>=Math.PI*2-1e-5){p.invalid=true;return;}
                span=(span%(Math.PI*2)+Math.PI*2)%(Math.PI*2);
                // Only short arcs used for rounded corners, not entities or circles.
                if(span>Math.PI+1e-4||++p.arcs>4){p.invalid=true;return;}
                const at=t=>p.points.push([x+r*Math.cos(t),y+r*Math.sin(t)]);
                at(start);at(end);
                for(let k=0;k<4;k++){
                    const angle=k*Math.PI/2,d=ccw?start-angle:angle-start;
                    if((d%(Math.PI*2)+Math.PI*2)%(Math.PI*2)<=span+1e-6)at(angle);
                }
                return;
            }
            if(name==='moveTo'&&++p.moves>1){p.invalid=true;return;}
            if(name==='lineTo')p.lines++;
            const n=name==='arcTo'?4:name==='bezierCurveTo'?6:name==='quadraticCurveTo'?4:2;
            for(let i=0;i<n;i+=2){
                if(!Number.isFinite(args[i])||!Number.isFinite(args[i+1])){p.invalid=true;break;}
                p.points.push([args[i],args[i+1]]);
            }
        }
        const pathProto=window.Path2D?.prototype;
        if(pathProto){
            for(const name of ['rect','roundRect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','arcTo','arc','ellipse','closePath','addPath']){
                const original=pathProto[name];if(typeof original!=='function')continue;
                pathProto[name]=function(...args){
                    let p=pathObjects.get(this);
                    if(!p){p=newPath();pathObjects.set(this,p);}
                    recordPath(p,name,args);
                    return original.apply(this,args);
                };
            }
        }
        for(const name of ['rect','roundRect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','arcTo','arc','ellipse','closePath']){
            if(!orig[name])continue;
            proto[name]=function(...args){
                recordPath(paths.get(this),name,args);
                return orig[name].apply(this,args);
            };
        }
        function pathBox(ctx,stroke=false,object=null){
            const p=object?pathObjects.get(object):paths.get(ctx);
            if(!p||p.invalid)return null;
            if(p.rect){const [x,y,w,h]=p.rect;return box(ctx,x+Math.min(0,w),y+Math.min(0,h),Math.abs(w),Math.abs(h));}
            if(stroke&&p.lines===1&&p.points.length===2&&Math.abs(p.points[0][1]-p.points[1][1])<.01&&ctx.lineWidth>=2){
                const a=p.points[0],b=p.points[1];
                return box(ctx,Math.min(a[0],b[0]),a[1]-ctx.lineWidth/2,Math.abs(a[0]-b[0]),ctx.lineWidth);
            }
            if((p.lines<2&&p.arcs!==4&&p.arcs!==2)||p.points.length<4||p.points.length>48)return null;
            let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
            for(const [px,py] of p.points){x=Math.min(x,px);y=Math.min(y,py);r=Math.max(r,px);b=Math.max(b,py);}
            // Closed rounded rectangles have axis-aligned edges; other paths are left alone.
            const edges=p.points.filter(([px,py])=>Math.abs(px-x)<.01||Math.abs(px-r)<.01||Math.abs(py-y)<.01||Math.abs(py-b)<.01);
            if(edges.length<p.points.length*.6)return null;
            if(p.arcs===2&&(r-x)/(b-y)<3)return null;
            return box(ctx,x,y,r-x,b-y);
        }
        for(const name of ['fill','stroke','fillRect','strokeRect']){
            if(!orig[name])continue;
            proto[name]=function(...args){
                markSprite(this);
                if(this.canvas?.id==='game-canvas'&&nxHudLanguage()!=='en'&&(name==='fill'||name==='fillRect')&&nativeTooltipColor(this.fillStyle)){
                    const direct=name==='fillRect',object=!direct&&typeof args[0]==='object'?args[0]:null;
                    const b=direct?box(this,args[0]+Math.min(0,args[2]),args[1]+Math.min(0,args[3]),Math.abs(args[2]),Math.abs(args[3])):pathBox(this,false,object);
                    if(b&&tooltipDrawCandidate(b,this.canvas.width,this.canvas.height,currentHover(this))){
                        let regions=nxTooltipRegions.get(this);if(!regions){regions=[];nxTooltipRegions.set(this,regions);}
                        if(regions.length<8)regions.push(b);
                    }
                }
                if(active(this)){
                    const direct=name.endsWith('Rect');
                    const object=!direct&&args[0]&&typeof args[0]==='object'?args[0]:null;
                    if(direct||args.length===0||name==='fill'&&typeof args[0]==='string'||object){
                        if(object)hudStats.path2D++;
                        const b=direct?box(this,args[0]+Math.min(0,args[2]),args[1]+Math.min(0,args[3]),Math.abs(args[2]),Math.abs(args[3])):pathBox(this,name==='stroke',object);
                        if((name==='fill'||name==='fillRect')&&nativeTooltipColor(this.fillStyle)&&nativeTooltipPaint(this,name,args,b))return;
                        let z=zoneFor(this,b);
                        if(!z&&b){
                            const track=frames.get(this)?.regions.find(r=>r.zone==='xp'&&b.x>=r.x-2&&b.x+b.w<=r.x+r.w+2&&Math.abs(b.y-r.y)<4&&Math.abs(b.h-r.h)<5);
                            if(track)z='xp';
                        }
                        if(z)return paint(this,name,args,z,b);
                    }
                }
                return orig[name].apply(this,args);
            };
        }
        // Only recolor muted olive pixels inside explicitly UI-named images.
        // Preserve the original artwork, transparency, selection indicators and map terrain.
        function slateAsset(img,zone){
            const src=img?.currentSrc||img?.src;
            if(typeof src!=='string')return null;
            const kind=hudAssetKind(src);
            if(!['panel','ui','map'].includes(kind))return null;
            const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
            if(!w||!h||w*h>1024*1024)return null;
            let cache=assets.get(img);
            if(!cache||cache.src!==src){cache={src,zones:new Map()};assets.set(img,cache);}
            if(cache.zones.has(zone))return cache.zones.get(zone);
            let result=null;
            try{
                const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
                const c=canvas.getContext('2d',{willReadFrequently:true});
                orig.drawImage.call(c,img,0,0,w,h);
                const image=c.getImageData(0,0,w,h),d=image.data;
                let changed=0;
                for(let i=0;i<d.length;i+=4){
                    const r=d[i],g=d[i+1],b=d[i+2];
                    if(d[i+3]===0)continue;
                    const max=Math.max(r,g,b),min=Math.min(r,g,b);
                    const mutedOlive=g>=r-9&&r>=b-8&&g-b>=7&&g-b<=80&&g<=170&&g-r<=45;
                    const mutedPanel=max<=125&&max-min<=30&&d[i+3]<245;
                    const brownPanel=zone==='tooltip'&&r>g+4&&g>=b-5&&r-b>=7&&r-b<=80&&max<=155;
                    if(!mutedOlive&&!mutedPanel&&!brownPanel)continue;
                    const lum=(r+g+b)/3;
                    d[i]=Math.round(lum*.43+19);d[i+1]=Math.round(lum*.48+28);d[i+2]=Math.round(lum*.51+36);changed++;
                }
                if(changed){c.putImageData(image,0,0);result=canvas;}
            }catch{/* Cross-origin or unsupported images retain the native appearance. */}
            cache.zones.set(zone,result);return result;
        }
        // Draw a Slate backing behind identified inventory artwork, independent of
        // the game's choice of cached paths or background textures.
        function isItemAsset(source){return hudAssetKind(source)==='item';}
        function paintItemBacking(ctx,b,zone){
            if(!b||!['slot','upgrade'].includes(zone)||b.w/b.h<.7||b.w/b.h>1.4||!orig.roundRect||!orig.beginPath||!orig.fill||!orig.stroke)return;
            // Keep the native artwork, interaction geometry, and current path intact.
            const Path=window.Path2D;
            if(!Path||typeof ctx.save!=='function'||typeof ctx.setTransform!=='function')return;
            const size=Math.min(b.w,b.h),pad=size*.035;
            const p=new Path();if(typeof p.roundRect!=='function')return;p.roundRect(b.x+pad,b.y+pad,b.w-2*pad,b.h-2*pad,Math.max(3,size*.085));
            ctx.save();
            try{
                ctx.setTransform(1,0,0,1,0,0);
                ctx.globalAlpha=1;
                ctx.fillStyle='rgba(53,66,74,.94)';
                ctx.strokeStyle='#596a73';ctx.lineWidth=Math.max(1,size*.018);
                orig.fill.call(ctx,p);orig.stroke.call(ctx,p);
                remember(ctx,zone,b);hudStats.spritePanels++;
            }finally{ctx.restore();}
        }

        // Resource icons are intentionally not recolored. Restyle the backing
        // before drawing the original icon, so the existing text stays on top.
        function resourceBacking(ctx,b){
            if(!window.Path2D||!ctx.save||!ctx.setTransform||!orig.fill)return;
            const W=ctx.canvas.width,H=ctx.canvas.height;
            const x=b.x+b.w*.55,y=b.y+b.h*.18,w=W-x,h=b.h*.66;
            if(w<.025*H||w>.22*H||h<.01*H||h>.085*H)return;
            const p=new window.Path2D();if(typeof p.roundRect!=='function')return;
            p.roundRect(x,y,w,h,Math.min(6,h*.16));
            ctx.save();
            try{ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.fillStyle='rgba(34,44,51,.92)';orig.fill.call(ctx,p);hudStats.resourcePanels++;}
            finally{ctx.restore();}
        }
        // Some client builds draw cached UI canvases. Inspect only small,
        // edge-aligned cached panels, once per source. Never sample the main
        // game canvas or a full-size world render. A muted, translucent backing
        // must be present on most of the outer edge before tinting is allowed.

        // The native renderer caches labels on transparent canvases before blitting.
        // Rebuild only recognized, single-label UI sprites, leaving the world font alone.
        function textSprite(img,b,W,H){
            const rec=spriteRecords.get(img);
            if(!rec||rec.mixed||!rec.draws.length||rec.w!==img.width||rec.h!==img.height)return null;
            const label=rec.draws[0].text;
            if(rec.draws.some(d=>d.text!==label))return null;
            const kind=hudTextKind(label,b,W,H);
            if(!kind)return null;
            const prev=spriteCopies.get(img);
            if(prev?.revision===rec.revision&&prev.kind===kind)return prev.canvas;
            try{
                const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
                const ctx=c.getContext('2d');if(!ctx)return null;
                // Replay the original positions, baseline and transform. Do not alter the value.
                for(const d of rec.draws){
                    const size=d.font.match(/\d+(?:\.\d+)?px/);if(!size)return null;
                    ctx.setTransform(d.transform);
                    ctx.font='600 '+size[0]+' system-ui, Arial, sans-serif';
                    ctx.textAlign=d.align;ctx.textBaseline=d.baseline;ctx.direction=d.direction;
                    ctx.globalAlpha=d.alpha;ctx.lineJoin=d.join;
                    ctx.lineWidth=Math.min(d.width,Math.max(1,parseFloat(size[0])*.10));
                    ctx.fillStyle=kind==='notice'?'#e9a365':'#e8eef0';ctx.strokeStyle='#222c33';
                    orig[d.name].call(ctx,d.text,d.x,d.y,...d.rest);
                }
                spriteCopies.set(img,{revision:rec.revision,kind,canvas:c});hudStats.textSprites++;
                return c;
            }catch{return null;}
        }
        const cachedHud=new WeakMap();
        let nextStaticRead=0;
        function cachedPanel(img,zone){
            if(!['leaderboard','toolbar','resource','slot','upgrade','xp','notice'].includes(zone))return null;
            if(!img||img.id==='game-canvas'||img===get('game-canvas')||img.src||img.currentSrc||typeof img.getContext!=='function')return null;
            const w=img.width,h=img.height;
            if(w<16||h<8||w>768||h>768||w*h>160000)return null;
            const revision=spriteRecords.get(img)?.revision;
            // Unknown sources can change without notice. Do not read them.
            if(revision===undefined)return null;
            let info=cachedHud.get(img);
            if(info&&(info.w!==w||info.h!==h||info.revision!==revision)){
                // Dynamic sources stay native for their lifetime, not alternating
                // between a stale tinted copy and freshly rendered content.
                info.dynamic=true;info.result=null;return null;
            }
            if(!info){info={w,h,zone,revision,result:null,seen:1,dynamic:false,checked:false};cachedHud.set(img,info);return null;}
            if(info.dynamic||info.zone!==zone)return null;
            if(info.checked)return info.result||null;
            info.seen++;
            const now=performance.now();
            if(info.seen<3||now<nextStaticRead)return null;
            nextStaticRead=now+500;
            info.checked=true;
            try{
                const c=img.getContext('2d');if(!c)return null;
                const raw=c.getImageData(0,0,w,h),d=raw.data;
                const muted=(r,g,b,a)=>{
                    const max=Math.max(r,g,b),min=Math.min(r,g,b);
                    const brown=r>g+4&&g>=b-5&&r-b>=7&&r-b<=80&&max>=40&&max<=155;
                    if(zone==='tooltip'||zone==='notice')return a>25&&brown;
                    if(zone==='xp')return a>25&&r>g*1.09&&r>b*1.09&&max<170;
                    return a>25&&a<250&&max<145&&max-min<65;
                };
                let good=0,total=0;
                for(let y=2;y<h-2;y+=Math.max(1,Math.floor(h/10)))for(let x=2;x<w-2;x+=Math.max(1,Math.floor(w/10))){
                    if(x>w*.2&&x<w*.8&&y>h*.2&&y<h*.8)continue;
                    const i=(y*w+x)*4;if(d[i+3]===0)continue;total++;
                    if(muted(d[i],d[i+1],d[i+2],d[i+3]))good++;
                }
                if(total<8||good/total<.7){info.result=null;return null;}
                const output=document.createElement('canvas');output.width=w;output.height=h;
                for(let i=0;i<d.length;i+=4){
                    if(!muted(d[i],d[i+1],d[i+2],d[i+3]))continue;
                    const shade=['slot','upgrade','xp'].includes(zone)?[53,66,74]:[34,44,51];
                    d[i]=shade[0];d[i+1]=shade[1];d[i+2]=shade[2];d[i+3]=Math.max(d[i+3],210);
                }
                output.getContext('2d').putImageData(raw,0,0);hudStats.cachedPanels++;
                info.result=output;
                return output;
            }catch{info.result=null;return null;}
        }
        if(orig.drawImage)proto.drawImage=function(img,...args){
            // Hide both direct and cached nickname draws, regardless of theme.
            if(this.canvas?.id==='game-canvas'&&img){
                const nick=ownStealthNickname(),rec=nick&&(spriteRecords.get(img)||nameplateBitmaps.get(img));
                if(rec&&!rec.mixed&&rec.w===img.width&&rec.h===img.height&&rec.draws.length&&rec.draws.every(d=>String(d.text).trim()===nick)){
                    const p=ownNameplateSpriteCenter(this.getTransform(),args,img.width,img.height);
                    if(p&&p.height<=this.canvas.height*.16&&ownStealthNameAt(nick,nick,p.x,p.y,this.canvas.width,this.canvas.height))return;
                }
            }
            if(this.canvas?.id==='game-canvas'&&img){
                const body=nxRankCapture(this,img,args);
                const rankRecord=spriteRecords.get(img)||nameplateBitmaps.get(img);
                const rank=nxRankNativeDraw(this,img,args,orig,rankRecord);if(rank)return nxRankDrawNativeReplacement(this,rank,orig);
                const rankSprite=nxRankCached(this,img,args,rankRecord,orig);
                if(rankSprite?.fallback){const result=orig.drawImage.call(this,rankSprite.crownPlan?.canvas||img,...args);nxRankDrawFallback(this,rankSprite.p,rankSprite.box,orig.drawImage,rankSprite.plan);nxRankDrawCachedCrowns(this,rankSprite.crownPlan,orig);return result;}
                if(rankSprite?.replacement)return nxRankDrawCachedReplacement(this,rankSprite,orig,args);
                nxCommunityCaptureBody(this,img,args);
                if(nxShopDraw(this,img,args,body,orig.drawImage))return;
            }
            const cosmetic=nxAiHandDraw(this,img,args)||nxAiBodyDraw(this,img,args)||winterHatDraw(this,img,args)||nxHatDraw(this,img,args);
            if(cosmetic){
                if(cosmetic.skip)return;
                hatSkinDraws++;
                if(cosmetic.turn){
                    const {cx,cy}=cosmetic.turn;
                    this.save();
                    try{
                        this.translate(cx,cy);nativeCosmeticRotate.call(this,Math.PI);this.translate(-cx,-cy);
                        return orig.drawImage.call(this,cosmetic.image,...cosmetic.args);
                    }finally{this.restore();}
                }
                return orig.drawImage.call(this,cosmetic.image,...cosmetic.args);
            }
            markSprite(this);
            nxRankCacheAsset(this,img,args);
            // Observe actual upgrade icon coordinates independently of Slate.
            if(alive&&upgradeOffer&&!upgradeOffer.sent&&cfg.rememberUpgrades&&this.canvas?.id==='game-canvas'&&img&&hudAssetKind(img.currentSrc||img.src)==='item'){
                const d=args.length===8?args.slice(4):args.length===4?args:args.length===2?[...args,img.naturalWidth||img.width,img.naturalHeight||img.height]:null;
                if(d){const b=box(this,...d);if(b&&hudAssetZone('item',b,this.canvas.width,this.canvas.height)==='upgrade')upgradeCaptureIcon(this.canvas,b,performance.now());}
            }
            // Capture the real wood icon bounds even when the Slate theme is off.
            if(alive&&this.canvas?.id==='game-canvas'&&img){
                const src=img.currentSrc||img.src||'';
                if(/(?:^|[/_-])wood(?:[_-](?:icon|resource))?\.(?:png|webp|svg)(?:[?#]|$)/i.test(src)||/resource[_-]wood\./i.test(src)){
                    const d=args.length===8?args.slice(4):args.length===4?args:args.length===2?[...args,img.naturalWidth||img.width,img.naturalHeight||img.height]:null;
                    if(d){const b=box(this,...d),W=this.canvas.width,H=this.canvas.height;
                        if(b&&b.x>W-.35*H&&b.y>.5*H&&b.w<.15*H&&b.h<.15*H)upgradeHudAnchor={...b,canvas:this.canvas,at:performance.now()};
                    }
                }
            }
            if(active(this)&&img){
                const source=img.currentSrc||img.src||'',kind=hudAssetKind(source);
                if(kind||(!source&&typeof img.getContext==='function')){
                    if(kind&&hudStats.assets.size<100)hudStats.assets.add(source.split(/[?#]/)[0].split('/').pop());
                    const d=args.length===8?args.slice(4):args.length===4?args:args.length===2?[...args,img.naturalWidth||img.width,img.naturalHeight||img.height]:null;
                    if(d){
                        const b=box(this,...d);
                        if(!kind&&args.length!==8){const label=textSprite(img,b,this.canvas.width,this.canvas.height);if(label)return orig.drawImage.call(this,label,...args);}
                        const z=kind?hudAssetZone(kind,b,this.canvas.width,this.canvas.height):zoneFor(this,b);
                        if(z){
                            if(isItemAsset(source)&&['slot','upgrade'].includes(z))paintItemBacking(this,b,z);
                            if(z==='resourceIcon')resourceBacking(this,b);
                            remember(this,z,b);
                            const image=kind?slateAsset(img,z):cachedPanel(img,z);
                            if(image){hudStats.images++;return orig.drawImage.call(this,image,...args);}
                        }
                    }
                }
            }
            return orig.drawImage.call(this,img,...args);
        };
        for(const name of ['fillText','strokeText']){
            if(!orig[name])continue;
            proto[name]=function(text,x,y,...rest){
                if(hideOwnStealthText(this,text,x,y,rest[0]))return;
                if(name==='fillText'&&this.canvas?.id==='game-canvas'&&nxRankActive()){
                    const label=String(text).trim();if(label&&(nxRankGuestName(label)||nxRankWearers().some(p=>nxRankName(p)===label))){
                        const b=nxRankTextBox(this,label,x,y,rest[0]),p=nxRankRememberLabel(this,label,b);
                        nxRankDrawFallback(this,p,b,orig.drawImage);
                    }
                }
                recordText(this,name,text,x,y,rest);
                if(this.canvas?.id==='game-canvas'&&nxHudLanguage()!=='en'&&typeof text==='string'){
                    const b=box(this,x,y,0,0),regions=nxTooltipRegions.get(this)||[];
                    text=nxCanvasTooltipLabel(text,b,regions);
                }
                if(active(this)&&(typeof text==='string'||typeof text==='number')&&String(text).length<=120){
                    const b=box(this,x,y,0,0),W=this.canvas.width,H=this.canvas.height;
                    if(b){
                        const label=String(text).trim();
                        const regions=frames.get(this)?.regions||[];
                        const inHud=regions.some(r=>b.x>=r.x-2&&b.x<=r.x+r.w+2&&b.y>=r.y-2&&b.y<=r.y+r.h+3);
                        const semantic=hudTextKind(label,b,W,H),age=semantic==='age';
                        const numeric=/^\d[\d,.]*(?:[kmb])?$/i.test(label)&&b.x>W-.16*H&&(b.y>.67*H||b.y<.45*H);
                        const choose=semantic==='choose',ping=semantic==='ping',notice=semantic==='notice';
                        const grid=/^[A-D][1-4]$/.test(label)&&b.x<.20*H&&b.y>.78*H;
                        const kill=/^\d+$/.test(label)&&b.x>W-.16*H&&b.y>.20*H&&b.y<.55*H;
                        const score=/^\d[\d,.]*(?:[kmb])?$/i.test(label)&&b.x>W-.36*H&&b.y<.38*H;
                        if(inHud||age||numeric||choose||ping||grid||kill||score||notice){
                            const font=this.font,stroke=this.strokeStyle,width=this.lineWidth,fill=this.fillStyle;
                            const size=font.match(/\d+(?:\.\d+)?px/);
                            if(size){
                                hudStats.text++;
                                try{
                                    this.font='600 '+size[0]+' system-ui, Arial, sans-serif';
                                    if(name==='strokeText'){this.strokeStyle='#222c33';this.lineWidth=Math.min(width,Math.max(1,parseFloat(size[0])*.10));}
                                    else if(age||choose||ping||kill||notice)this.fillStyle=notice?'#e9a365':'#e8eef0';
                                    return orig[name].call(this,text,x,y,...rest);
                                }finally{this.font=font;this.strokeStyle=stroke;this.lineWidth=width;this.fillStyle=fill;}
                            }
                        }
                    }
                }
                return orig[name].call(this,text,x,y,...rest);
            };
        }
    }



    function hudDiagnostics(){
        const dom=['leaderboard','leaderboard-container','leaderboard-wrapper','inventory','inventory-container','age-bar','xp-bar','minimap','minimap-wrapper','resources','resources-container','resource-container','game-canvas','top-wrap-right','tooltip','item-tooltip','upgrade-tooltip','pop-pack-builder'].map(id=>{
            const el=get(id);return el?{id,tag:el.tagName,visible:visible(el)}:null;
        }).filter(Boolean);
        return JSON.stringify({version:NX_VERSION,serverSwitch:{...switchStats},theme:cfg.gameTheme,hatSkin:cfg.winterHatSkin,hatSkinDraws,hatSkinUnmatched,aiSkinLayers:{...nxAiRenderStats},gameVisible:hudPlaying,canvases:[...hudStats.canvases],drawCalls:hudStats.calls,restyledPanels:hudStats.rectangles,restyledImages:hudStats.images,restyledText:hudStats.text,spritePanels:hudStats.spritePanels,resourcePanels:hudStats.resourcePanels,cachedPanels:hudStats.cachedPanels,textSprites:hudStats.textSprites,nativeTooltipPaints:hudStats.nativeTooltipPaints||0,unmatchedStyles:[...hudStats.unmatched],path2D:hudStats.path2D,contextTypes:[...hudStats.contexts],zones:hudStats.zones,uiAssets:[...hudStats.assets],styles:[...hudStats.styles],dom},null,2);
    }




    // Sandbox purchases are ordinary hat requests (client packet 5).
    // Store confirmations (server packet 5, ID/state pairs) are authoritative.
    // Protocol: Sploop.io Socket API, GreasyFork 550560; Sploop++ 486388.
    // Reset ownership on each spawn/death, retain only verified item identity per socket.
    const HAT_BUY_CATALOG=[
        ['Bush Hat',250],['Berserker Gear',5000],['Jungle Gear',3000],['Crystal Gear',5000],
        ['Spike Gear',1000],['Immunity Gear',4000],['Boost Hat',1500],['Apple Hat',150],
        ['Scuba Gear',4000],['Hood',3500],['Demolist',4000],['Winter Hat',700]
    ];
    const hatSessions=new WeakMap();
    const HAT_SEND_GAP=420,HAT_RETRY_MIN=3500,HAT_RETRY_MAX=30000,HAT_ACK_WAIT=1600,HAT_SPAWN_SETTLE=1100,HAT_DOM_SETTLE=450;
    function hatSession(socket){
        let s=hatSessions.get(socket);
        if(!s){s={mode:null,started:false,states:new Map(),attempts:new Map(),nextSend:0,manualUntil:0,spawnAt:0,pending:null,dom:new Map(),winterId:null,manualHat:null};hatSessions.set(socket,s);}
        return s;
    }
    function resetHatOwnership(s,now){
        s.states.clear();s.attempts.clear();s.dom.clear();s.pending=null;
        s.nextSend=now+HAT_SPAWN_SETTLE;s.manualUntil=0;s.manualHat=null;
    }
    function endHatLife(socket){
        const s=hatSessions.get(socket);if(!s)return;
        resetHatOwnership(s,performance.now());s.started=false;
    }
    function startHatSession(socket,mode,now=performance.now()){
        const s=hatSession(socket);
        // Initial store packets on a new socket may arrive before spawn.
        // On repeated spawns never inherit the preceding life cache.
        if(s.started)resetHatOwnership(s,now);
        s.mode=mode;s.started=true;s.spawnAt=now;s.dom.clear();
        s.pending=null;s.attempts.clear();s.manualHat=null;s.manualUntil=0;
        // Authoritative store packets can be used immediately; only DOM fallback settles.
        s.nextSend=now;
    }
    function noteNativeHatRequest(socket,id,now){
        const s=hatSessions.get(socket);if(!s)return;
        s.manualUntil=Math.max(s.manualUntil,now+1800);
        s.nextSend=Math.max(s.nextSend,now+HAT_SEND_GAP);
        // Learn seasonal identity only from the actual native request for
        // a real user gesture, not a guessed sprite number.
        if(s.manualHat?.name==='Winter Hat'&&now-s.manualHat.at<=900&&id>11&&id<=64)s.winterId=id;
        s.manualHat=null;
    }
    function recordHatDom(s,list,now){
        if(!list||now-s.spawnAt<HAT_SPAWN_SETTLE){s.dom.clear();return;}
        for(const [name,state] of list){
            const old=s.dom.get(name);
            if(!old||old.state!==state)s.dom.set(name,{state,since:now});
        }
        for(const name of s.dom.keys())if(!list.has(name))s.dom.delete(name);
    }
    function stableHatDom(s,name,now){
        const d=s.dom.get(name);return d&&now-d.since>=HAT_DOM_SETTLE?d.state:null;
    }
    function decodeHatStore(p){
        if(p[0]!==5||p.length<3||(p.length-1)%2||p.length>65)return null;
        const pairs=new Map();
        for(let i=1;i<p.length;i+=2){
            const id=p[i],state=p[i+1];
            if(id>64||state>2||pairs.has(id))return null;
            if(id!==0)pairs.set(id,state);
        }
        return pairs;
    }
    function observeHatStore(socket,p){
        const pairs=decodeHatStore(p);if(!pairs)return;
        const s=hatSession(socket);
        for(const [id,state] of pairs){
            const previous=s.states.get(id);
            s.states.set(id,state);
            if(state===1||state===2){
                s.attempts.delete(id);
                if(s.pending?.id===id)s.pending=null;
            }else if(previous===1||previous===2){
                // Server revoked ownership: discard old confirmation and retry.
                s.attempts.delete(id);s.dom.clear();
            }
        }
        if(socket===ws&&alive&&cfg.autoBuyHats)queueMicrotask(autoBuyHatTick);
    }
    function hatBuyList(content){
        if(!content)return null;
        const out=new Map(),duplicate=new Set();
        for(const item of content.querySelectorAll('.menu-item')){
            const header=item.querySelector('.header'),button=item.querySelector('.hat_action_button');
            const i=HAT_BUY_CATALOG.findIndex(([name])=>name.toLowerCase()===header?.textContent.trim().toLowerCase());
            if(i<0||!button)continue;
            const name=HAT_BUY_CATALOG[i][0],price=HAT_BUY_CATALOG[i][1],state=button.textContent.trim().toUpperCase();
            if(state==='BUY'){
                const raw=item.querySelector('.hat_price_tag,.pricing')?.textContent.trim().replace(/[,\s]/g,'');
                if(!raw||!/^[0-9]+$/.test(raw)||Number(raw)!==price)continue;
            }else if(!['EQUIP','UNEQUIP','EQUIPPED'].includes(state))continue;
            if(out.has(name)){out.delete(name);duplicate.add(name);}
            if(!duplicate.has(name))out.set(name,state);
        }
        return out;
    }
    function confirmedWinterHatId(s,list){
        // Do not infer the seasonal equipment ID from a sprite filename.
        if(!list||!list.has('Winter Hat'))return null;
        if(Number.isInteger(s.winterId)&&s.winterId>11&&s.winterId<=64)return s.winterId;
        if(list.size!==HAT_BUY_CATALOG.length)return null;
        const ids=[...s.states.keys()];
        if(ids.length!==12||!Array.from({length:11},(_,i)=>i+1).every(id=>s.states.has(id)))return null;
        const extras=ids.filter(id=>id>11);
        if(extras.length!==1)return null;
        s.winterId=extras[0];return s.winterId;
    }
    function hatPurchasePlan(s,list,now){
        const winter=confirmedWinterHatId(s,list),owned=new Set(),missing=[],unknown=[];
        const entries=HAT_BUY_CATALOG.map(([name],i)=>[i<11?i+1:winter,name]);
        for(const [id,name] of entries){
            if(id===null){unknown.push(name);continue;}
            const state=s.states.get(id),dom=stableHatDom(s,name,now);
            // Never resend an owned hat's toggle from an obsolete BUY label.
            if(state===1||state===2){
                owned.add(id);s.attempts.delete(id);
            }else if(state===0){
                missing.push(id);
            }else if(dom==='BUY')missing.push(id);
            else if(dom&&dom!=='BUY'){
                // Native UI fallback only once stable in this life. If an
                // unconfirmed request exists, wait for real store feedback.
                if(!s.attempts.has(id))owned.add(id);
                else unknown.push(id);
            }else unknown.push(id);
        }
        const ready=missing.filter(id=>now>=(s.attempts.get(id)?.next??0));
        ready.sort((a,b)=>(s.attempts.get(a)?.count??0)-(s.attempts.get(b)?.count??0));
        return {owned,missing,unknown,ready};
    }
    function autoBuyHatTick(now=performance.now()){
        const status=get('aio-auto-hat-status');
        if(!cfg.autoBuyHats){setText(status,'Disabled');return;}
        const socket=ws;
        if(!socket||socket.readyState!==1){setText(status,'Waiting for a match');return;}
        const s=hatSessions.get(socket);
        if(!s?.started||!alive){setText(status,'Waiting for a match');return;}
        // Wait for late native mode initialization, without reinterpreting a known mode.
        if(s.mode===null&&!opened&&performance.now()>switchIntentUntil)s.mode=currentMode();
        if(s.mode===null){setText(status,'Waiting for game mode');return;}
        if(s.mode!=='sandbox'){setText(status,'Sandbox only');return;}
        if(automationBlocked()){setText(status,'Waiting for a match');return;}
        const settling=now-s.spawnAt<HAT_SPAWN_SETTLE;
        const list=hatBuyList(get('hat_menu_content'));
        // Never trust a previous life's DOM labels during startup. The plan
        // may still use explicit server ownership states, including state 0.
        recordHatDom(s,list,now);
        // The native player's currently equipped hat is positive ownership
        // evidence, not an instruction to toggle it again.
        if(ownPosition&&now-lastPlayerTick<=1000&&ownPosition.hat>0&&ownPosition.hat<=64&&s.states.get(ownPosition.hat)!==0){
            s.states.set(ownPosition.hat,2);s.attempts.delete(ownPosition.hat);
            if(s.pending?.id===ownPosition.hat)s.pending=null;
        }
        const plan=hatPurchasePlan(s,list,now);
        // During the startup window, a missing state must be explicit in
        // server data, even if a future DOM fallback changes its behavior.
        if(settling)plan.ready=plan.ready.filter(id=>s.states.get(id)===0);
        if(s.pending&&now>=s.pending.until)s.pending=null;
        if(plan.owned.size===HAT_BUY_CATALOG.length){setText(status,'All 12 hats purchased · this server');return;}
        const progress=plan.owned.size+'/12 hats confirmed';
        if(!plan.missing.length){setText(status,settling?progress+' · waiting for server shop data':progress+' · waiting for shop data');return;}
        if(creatorPending||millJob||s.pending||socket.bufferedAmount>=2048||now<s.manualUntil||now<s.nextSend||hatShopUserInteracting()){
            setText(status,progress+' · waiting');return;
        }
        if(!plan.ready.length){setText(status,progress+' · retrying missing hats automatically');return;}
        const id=plan.ready[0],count=(s.attempts.get(id)?.count??0)+1;
        s.nextSend=now+HAT_SEND_GAP;
        s.attempts.set(id,{count,next:now+Math.min(HAT_RETRY_MAX,HAT_RETRY_MIN*2**Math.min(count-1,4))});
        s.pending={id,until:now+HAT_ACK_WAIT};
        try{
            if(socket===ws&&alive&&socket.readyState===1&&cfg.autoBuyHats){
                send(5,id);
                setText(status,progress+' · '+(count===1?'buying':'retrying')+' hat '+id);
            }
        }catch{s.pending=null;setText(status,progress+' · waiting to retry');}
    }
    function retryMissingHats(){
        const s=ws&&hatSessions.get(ws);
        if(s){s.attempts.clear();s.nextSend=0;}
    }

    let hatHoverRow=null,hatHoverPoint=null,hatHoverLabel=null;
    function hatShopUserInteracting(){
        return !!(hatHoverRow?.isConnected&&visible(get('hat-menu'))&&hatHoverPoint&&hatHoverPoint.action);
    }
    function hideHatHover(){
        hatHoverRow=null;hatHoverPoint=null;
        if(hatHoverLabel)hatHoverLabel.hidden=true;
    }
    function updateHatHover(){
        const menu=get('hat-menu'),row=hatHoverRow,point=hatHoverPoint;
        if(!menu||!visible(menu)||!row?.isConnected||!menu.contains(row)||!point){hideHatHover();return;}
        const rect=row.getBoundingClientRect();
        if(point.x<rect.left||point.x>rect.right||point.y<rect.top||point.y>rect.bottom){hideHatHover();return;}
        const name=row.querySelector('.header')?.textContent.trim();
        if(!name){hideHatHover();return;}
        if(!hatHoverLabel?.isConnected){
            hatHoverLabel=document.createElement('div');hatHoverLabel.id='aio-native-hat-hover';
            hatHoverLabel.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;background:#35424a;color:#fff;padding:6px 10px;border:1px solid #71838e;border-radius:5px;font:700 13px/1.3 system-ui,Arial,sans-serif;white-space:nowrap;box-shadow:0 2px 6px #0005;';
            document.body.append(hatHoverLabel);
        }
        if(hatHoverLabel.textContent!==name)hatHoverLabel.textContent=name;
        hatHoverLabel.hidden=false;
        const menuRect=menu.getBoundingClientRect(),box=hatHoverLabel.getBoundingClientRect(),w=box.width,h=box.height;
        // Prefer beside the full shop HUD. On narrow screens place beside
        // the hovered item without covering its native action button.
        let x=menuRect.right+8;
        if(x+w>innerWidth-4)x=menuRect.left-w-8;
        if(x<4)x=rect.right+8+w<=innerWidth-4?rect.right+8:rect.left-w-8;
        let y=rect.top+(rect.height-h)/2;
        if(x<4){x=point.x+14;if(x+w>innerWidth-4)x=point.x-w-14;y=rect.bottom+5;if(y+h>innerHeight-4)y=rect.top-h-5;}
        hatHoverLabel.style.left=Math.max(4,Math.min(innerWidth-w-4,x))+'px';
        hatHoverLabel.style.top=Math.max(4,Math.min(innerHeight-h-4,y))+'px';
    }
    window.addEventListener('pointermove',e=>{
        if(e.pointerType==='touch'||!(e.target instanceof Element)){hideHatHover();return;}
        const row=e.target.closest('#hat-menu #hat_menu_content .menu-item');
        if(!row){hideHatHover();return;}
        hatHoverRow=row;hatHoverPoint={x:e.clientX,y:e.clientY,action:!!e.target.closest('.hat_action_button')};updateHatHover();
    },{capture:true,passive:true});
    window.addEventListener('blur',hideHatHover);
    window.addEventListener('resize',updateHatHover);
    // Pause automated buying before the native mouseup/click handler sends
    // its request. Observe only, never replace the game's action handlers.
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend']){
        window.addEventListener(type,e=>{
            if(!e.isTrusted||!(e.target instanceof Element))return;
            const button=e.target.closest('#hat-menu #hat_menu_content .hat_action_button');
            const row=button?.closest('.menu-item'),session=ws&&hatSessions.get(ws);
            if(!row||!session)return;
            const now=performance.now(),name=row.querySelector('.header')?.textContent.trim();
            session.manualUntil=Math.max(session.manualUntil,now+1800);
            session.manualHat={name,at:now};
        },{capture:true,passive:true});
    }

    // Hat shop: preserve the original item nodes, prices, and purchase/equip events.
    function paintHatShop(){
        const menu=get('hat-menu'),control=get('aio-hat-transparent');
        if(!menu||!control)return;
        const on=!!cfg.hatShopTransparent;
        menu.classList.toggle('aio-hat-transparent',on);
        control.setAttribute('aria-checked',String(on));
        control.title=on?'Restore full shop layout':'Make shop transparent and compact';
        const square=control.querySelector('.aio-hat-square');
        if(square)square.textContent=on?'✓':'';
    }
    function toggleHatShopTransparency(){
        cfg.hatShopTransparent=!cfg.hatShopTransparent;
        save();paintHatShop();
    }
    // Own just the custom control's input events, before native game handlers.
    function hatToggleTarget(e){
        return e.target instanceof Element&&e.target.closest('#aio-hat-transparent');
    }
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend']){
        window.addEventListener(type,e=>{if(hatToggleTarget(e))e.stopImmediatePropagation();},{capture:true,passive:true});
    }
    window.addEventListener('click',e=>{
        if(!hatToggleTarget(e))return;
        e.preventDefault();e.stopImmediatePropagation();toggleHatShopTransparency();
    },true);
    window.addEventListener('keydown',e=>{
        if(!hatToggleTarget(e)||!['Enter',' '].includes(e.key))return;
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)toggleHatShopTransparency();
    },true);
    window.addEventListener('keyup',e=>{
        if(hatToggleTarget(e)&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    // Retired Pumpkin's Curse stays in the game's internal DOM/state but
    // is never presented as a purchasable/equippable item in our shop.
    function retiredHatName(name){
        const normalized=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[’‘`´]/g,"'").replace(/\s+/g,' ');
        return /^(?:pumpking?(?:\s*\x27?s)?\s+curse|pumpking? hat|pumpking?|chapeu de abobora)(?:\s*[:\-–—].*)?$/.test(normalized);
    }
    let retiredHatObserver=null,retiredHatContent=null;
    function observeRetiredHatShop(content){
        if(retiredHatContent===content)return;
        retiredHatObserver?.disconnect();retiredHatContent=content;
        retiredHatObserver=new MutationObserver(()=>hideRetiredHatRows(content));
        retiredHatObserver.observe(content,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['style','class','hidden','data-aio-retired-hat']});
    }
    function hideRetiredHatRows(content){
        if(!content)return;
        for(const row of content.querySelectorAll('.menu-item')){
            const name=row.querySelector('.header')?.textContent;
            const desc=row.querySelector('.description')?.textContent.trim().toLowerCase().replace(/\s+/g,' ');
            const retired=retiredHatName(name)||retiredHatName(row.querySelector('img')?.alt)||desc==='its curse makes you kill';
            if(retired){
                if(!row.hasAttribute('data-aio-retired-hat')){
                    row.setAttribute('data-aio-retired-hat','');
                    row.dataset.aioPreviousDisplay=row.style.getPropertyValue('display');
                    row.dataset.aioPreviousPriority=row.style.getPropertyPriority('display');
                }
                // Inline !important wins even against native and compact-mode
                // display:flex!important. Preserve the underlying native node.
                if(row.style.getPropertyValue('display')!=='none'||row.style.getPropertyPriority('display')!=='important')row.style.setProperty('display','none','important');
                if(!row.hidden)row.hidden=true;
            }else if(row.hasAttribute('data-aio-retired-hat')){
                row.removeAttribute('data-aio-retired-hat');row.hidden=false;
                const prev=row.dataset.aioPreviousDisplay,priority=row.dataset.aioPreviousPriority;
                if(prev)row.style.setProperty('display',prev,priority||'');else row.style.removeProperty('display');
                delete row.dataset.aioPreviousDisplay;delete row.dataset.aioPreviousPriority;
            }
        }
    }
    function setupHatShop(){
        const menu=get('hat-menu'),content=get('hat_menu_content');
        if(!menu||!content||!menu.contains(content)){hideHatHover();return;}
        hideRetiredHatRows(content);updateHatHover();
        if(!get('aio-hat-shop-style')){
            const style=document.createElement('style');style.id='aio-hat-shop-style';
            style.textContent=`
                html #hat-menu#hat-menu#hat-menu#hat-menu .menu-item[data-aio-retired-hat],html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item[data-aio-retired-hat]{display:none!important;pointer-events:none!important;}
                html #hat-menu#hat-menu.aio-hat-large {
                    position:fixed!important; left:50%!important; top:50%!important;
                    right:auto!important; bottom:auto!important; margin:0!important;
                    transform:translate(-50%,-50%)!important;
                    width:min(1200px,96vw)!important; max-width:96vw!important;
                    height:auto!important; min-height:0!important; max-height:94vh!important;
                    padding:10px!important; box-sizing:border-box!important;
                    overflow:visible!important;
                }
                html #hat-menu#hat-menu.aio-hat-large #hat_menu_content {
                    width:100%!important; max-width:none!important;
                    height:auto!important; min-height:0!important;
                    max-height:calc(94vh - 100px)!important;
                    box-sizing:border-box!important; padding:6px!important;
                    overflow-y:auto!important; overflow-x:hidden!important;
                    flex:1 1 auto!important;
                }
                #hat-menu#hat-menu.aio-hat-large .aio-hat-grid {
                    display:grid!important;
                    grid-template-columns:repeat(4,minmax(0,1fr))!important;
                    grid-auto-rows:auto!important; align-items:stretch!important;
                    gap:6px!important; width:100%!important; box-sizing:border-box!important;
                }
                #hat-menu#hat-menu.aio-hat-large .menu-item {
                    display:flex!important; flex-wrap:wrap!important; align-items:center!important;
                    justify-content:center!important; gap:4px 8px!important;
                    width:100%!important; height:auto!important; min-height:0!important;
                    max-width:none!important; max-height:none!important;
                    margin:0!important; padding:6px!important; box-sizing:border-box!important;
                }
                #hat-menu#hat-menu.aio-hat-large .menu-item :is(.column-flex,.column-flex-extra,.menu-pricing) {
                    min-width:0!important; max-width:100%!important; width:auto!important;
                    flex-shrink:1!important; margin:0!important;
                }
                #hat-menu#hat-menu.aio-hat-large .menu-item .column-flex-extra {
                    flex:1 1 85px!important;
                }
                #hat-menu#hat-menu.aio-hat-large .menu-item :is(.header,.description,.pricing,.hat_price_tag) {
                    white-space:normal!important; overflow-wrap:anywhere!important;
                    line-height:1.15!important; font-size:12px!important;
                }
                #hat-menu#hat-menu.aio-hat-large .menu-item .description {font-size:10px!important;}
                #hat-menu#hat-menu.aio-hat-large .menu-item img {
                    max-width:62px!important; max-height:62px!important; object-fit:contain!important;
                }
                #hat-menu#hat-menu.aio-hat-large .hat_action_button {
                    min-width:65px!important; max-width:100%!important;
                    width:auto!important; padding:5px 8px!important; margin:0!important;
                    font-size:12px!important; box-sizing:border-box!important;
                }
                @media(max-width:1050px){
                    #hat-menu#hat-menu.aio-hat-large .aio-hat-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;}
                }
                @media(max-width:680px){
                    #hat-menu#hat-menu.aio-hat-large .aio-hat-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;}
                }
                @media(max-width:350px){
                    #hat-menu#hat-menu.aio-hat-large .aio-hat-grid{grid-template-columns:1fr!important;}
                }
                html #hat-menu#hat-menu #aio-hat-transparent {
                    display:flex!important; align-items:center!important; justify-content:center!important;
                    gap:8px!important; width:max-content!important; height:30px!important;
                    min-height:30px!important; margin:4px auto!important; padding:0 10px!important;
                    position:relative!important; z-index:20!important; pointer-events:auto!important;
                    background:transparent!important; border:0!important; box-shadow:none!important;
                    color:#f0f5f7!important; font:600 12px/1.3 system-ui,Arial,sans-serif!important;
                    text-shadow:0 1px 3px #111,0 0 3px #111!important; cursor:pointer!important;
                    user-select:none!important;
                }
                #aio-hat-transparent .aio-hat-square {
                    display:inline-flex!important; align-items:center!important; justify-content:center!important;
                    width:18px!important; height:18px!important; flex:0 0 18px!important;
                    border:2px solid #e8eef0!important; border-radius:3px!important;
                    box-sizing:border-box!important; background:#35424a!important;
                    color:white!important; font:700 14px/1 system-ui!important;
                    pointer-events:none!important;
                }
                #aio-hat-transparent[aria-checked="true"] .aio-hat-square {
                    background:#92b5c7!important; color:#222c33!important; text-shadow:none!important;
                }
                /* Outrank Slate's popup selector, including its :is() maximum specificity.
                   Transparent surfaces only: never erase native action buttons or their labels. */
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent,
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent::before,
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent::after,
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent :is(#hat_menu_content,.aio-hat-grid,.pop-box,.pop-top,.menu-item,.subcontent-bg,.content,.menu-pricing,.header,.description,.menu-title,.hat-shop-title,.shop-title,.pop-title):not(:is(button,a,[role="button"],.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-3,.action,.hat_action_button)):not(:is(button,a,[role="button"],.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-3,.action,.hat_action_button) *) {
                    background-color:transparent!important;
                    background-image:none!important;
                    border-color:transparent!important;
                    box-shadow:none!important;
                    backdrop-filter:none!important;
                    -webkit-backdrop-filter:none!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent :is(.header,.description,.pricing,.hat_price_tag,.menu-title,.hat-shop-title,.shop-title,.pop-title,.text-shadowed-4):not(:is(button,.hat_action_button,.action,.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-3) *) {
                    color:#f0f5f7!important;
                    text-shadow:0 1px 3px #111,0 0 3px #111!important;
                    -webkit-text-stroke:0!important;
                }

                /* Compact layout only while Transparent shop is checked.
                   Native item elements and their purchase/equip handlers stay intact. */
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent.aio-hat-large {
                    width:min(750px,94vw)!important;
                    max-width:94vw!important;
                    padding:6px!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent #hat_menu_content {
                    padding:2px!important;
                    margin-top:4px!important;
                    max-height:calc(94vh - 90px)!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .aio-hat-grid {
                    grid-template-columns:repeat(auto-fit,minmax(96px,1fr))!important;
                    gap:3px!important;
                    grid-auto-rows:auto!important;
                    align-items:start!important;
                    justify-content:center!important;
                    padding:0!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item {
                    display:flex!important;
                    flex-direction:column!important;
                    flex-wrap:nowrap!important;
                    align-items:center!important;
                    justify-content:flex-start!important;
                    gap:2px!important;
                    padding:3px 1px!important;
                    margin:0!important;
                    min-height:0!important;
                    height:auto!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item :is(.header,.description):not(:is(button,.action,.hat_action_button,.green-button,.orange-button,.red-button,[role="button"]) *) {
                    display:none!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item .column-flex-extra:has(:is(.header,.description)):not(:has(:is(img,canvas,svg,button,a,[role="button"],.action,.hat_action_button,.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-3,.pricing,.hat_price_tag,.menu-pricing))) {
                    display:none!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item :is(.column-flex,.column-flex-extra,.menu-pricing) {
                    flex:0 0 auto!important;
                    width:auto!important;
                    min-width:0!important;
                    max-width:100%!important;
                    padding:0!important;
                    margin:0!important;
                    align-items:center!important;
                    justify-content:center!important;
                    gap:2px!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item img {
                    max-width:48px!important;
                    max-height:48px!important;
                    object-fit:contain!important;
                    margin:0!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item .menu-pricing {
                    display:flex!important;
                    flex-direction:column!important;
                    align-items:center!important;
                    justify-content:center!important;
                    gap:3px!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item :is(.pricing,.hat_price_tag) {
                    margin:0!important;
                    padding:0!important;
                    font-size:11px!important;
                    text-align:center!important;
                }
                html #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item :is(.hat_action_button,.action,button,.green-button,.orange-button,.red-button,.dark-blue-button,.dark-blue-button-3) {
                    width:66px!important;
                    min-width:0!important;
                    max-width:100%!important;
                    min-height:25px!important;
                    height:auto!important;
                    padding:4px 2px!important;
                    margin:0!important;
                    font-size:11px!important;
                    line-height:1.15!important;
                    box-sizing:border-box!important;
                }
            `;
            (document.head||document.documentElement).append(style);
        }
        menu.classList.add('aio-hat-large');
        // Identify the native list parent(s), without moving or cloning items.
        const items=content.querySelectorAll('.menu-item');
        for(const item of items)if(item.parentElement&&content.contains(item.parentElement))item.parentElement.classList.add('aio-hat-grid');
        let control=menu.querySelector('#aio-hat-transparent');
        if(!control){
            control=document.createElement('button');control.type='button';control.id='aio-hat-transparent';
            control.setAttribute('role','checkbox');
            const square=document.createElement('span');square.className='aio-hat-square';square.setAttribute('aria-hidden','true');
            control.append(square,document.createTextNode('Transparent shop'));
            // Insert directly into the menu, not into the dynamic list of hats.
            const top=menu.querySelector('.pop-top');
            if(top&&top.parentElement===menu)top.after(control);
            else menu.prepend(control);
        }
        paintHatShop();nxHatShopUi();
        if(!winterUiObserver)observeWinterHatUi();
        observeRetiredHatShop(content);
    }

    // In-game Slate appearance. Reference selectors: W-MOD, Sploop.io Plus, spikeMod.
    function setupGameTheme() {
        if(!document.documentElement)return;
        let style=get('aio-game-theme-style');
        if(!style){
            style=document.createElement('style');style.id='aio-game-theme-style';
            style.textContent="\n/* NEXUS Slate — native HUD. CSS only; retain native layout, visibility and events. */\nhtml.aio-game-slate {\n    --nx-panel: #222c33;\n    --nx-field: #35424a;\n    --nx-line: #4c5a62;\n    --nx-fg: #e8eef0;\n    --nx-muted: #aab8bf;\n    --nx-accent: #92b5c7;\n    --nx-gold: #e9a365;\n    --nx-positive: #8db4a0;\n    --nx-danger: #d78c89;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-progress-loss,#pop-confirmation,#pop-death,#pop-disconnected,#pop-kick,#pop-error,#pop-pack-builder,#pop-ui > .pop:not(#pop-settings),#pop-ui > [id^=\"pop-\"]:not(#pop-settings)):not(#hat-menu.aio-hat-transparent) {\n    background-color: var(--nx-panel)!important;\n    color: var(--nx-fg)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 12px!important;\n    box-shadow: 0 8px 26px rgba(0,0,0,.24)!important;\n    text-shadow: none!important;\n    font-family: system-ui,Arial,sans-serif!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(.pop-title,.menu-title,.hat-shop-title,.shop-title,.text-shadowed-4):not(#pop-settings *) {\n    font-family: system-ui,Arial,sans-serif!important;\n    color: var(--nx-fg)!important;\n    text-shadow: none!important;\n    -webkit-text-stroke: 0!important;\n    font-weight: 700!important;\n}\nhtml.aio-game-slate :is(#hat_menu_content,#clan_menu_content) {\n    background-color: transparent!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 8px!important;\n    box-shadow: none!important;\n    scrollbar-width: thin;\n    scrollbar-color: var(--nx-accent) var(--nx-panel);\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu) :is(.menu-item,.subcontent-bg) {\n    background-color: var(--nx-field)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 7px!important;\n    box-shadow: none!important;\n    color: var(--nx-fg)!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu) .menu-item {\n    margin-bottom: 5px;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu) :is(.header,.description,.column-flex-extra,.menu-pricing,.pricing,.hat_price_tag) {\n    font-family: system-ui,Arial,sans-serif!important;\n    text-shadow: none!important;\n    -webkit-text-stroke: 0!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu) .header {\n    color: var(--nx-fg)!important;\n    font-weight: 650!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu) .description {\n    color: var(--nx-muted)!important;\n}\nhtml.aio-game-slate #hat-menu :is(.pricing,.hat_price_tag) {\n    color: var(--nx-gold)!important;\n    font-variant-numeric: tabular-nums;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(button,.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-3,.action,.hat_action_button):not(#pop-settings *) {\n    border-color: var(--nx-line)!important;\n    border-radius: 6px!important;\n    box-shadow: none!important;\n    font-family: system-ui,Arial,sans-serif!important;\n    text-shadow: none!important;\n    -webkit-text-stroke: 0!important;\n    font-weight: 650!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(button,.dark-blue-button,.dark-blue-button-3,.action):not(#pop-settings *) {\n    background-color: var(--nx-field)!important;\n    color: var(--nx-fg)!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) .green-button:not(#pop-settings *) {\n    background-color: #3c5a51!important;\n    color: #e1f2e9!important;\n    border-color: #668d7d!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) .orange-button:not(#pop-settings *) {\n    background-color: var(--nx-gold)!important;\n    color: #242b2d!important;\n    border-color: var(--nx-gold)!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) .red-button:not(#pop-settings *) {\n    background-color: #593e42!important;\n    color: #f3d9d8!important;\n    border-color: #9c6263!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(button,.action,.green-button,.red-button,.orange-button,.dark-blue-button):not(#pop-settings *):not(:disabled):hover {\n    border-color: var(--nx-accent)!important;\n    filter: brightness(1.09);\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(.active,.selected,.dark-blue-button-3-active,[aria-pressed=\"true\"],[aria-selected=\"true\"]):not(#pop-settings *) {\n    border-color: var(--nx-accent)!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#pop-ui) :is(button,.action,[role=\"button\"]):is(:disabled,[aria-disabled=\"true\"]):not(#pop-settings *) {\n    opacity: .65!important;\n    cursor: not-allowed!important;\n}\nhtml.aio-game-slate :is(#clan-menu,#chat-wrapper,#pop-ui) :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=hidden]),textarea,select):not(#pop-settings *) {\n    background-color: var(--nx-field)!important;\n    color: var(--nx-fg)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 7px!important;\n    box-shadow: none!important;\n    font-family: system-ui,Arial,sans-serif!important;\n    text-shadow: none!important;\n    -webkit-text-stroke: 0!important;\n}\nhtml.aio-game-slate :is(#clan-menu,#chat-wrapper,#pop-ui) :is(input,textarea):not(#pop-settings *)::placeholder {\n    color: var(--nx-muted)!important;\n}\nhtml.aio-game-slate :is(#hat-menu,#clan-menu,#chat-wrapper,#pop-ui) :is(input,textarea,button,select,[role=\"button\"]):not(#pop-settings *):focus-visible {\n    outline: 2px solid var(--nx-accent)!important;\n    outline-offset: 2px;\n}\nhtml.aio-game-slate #pop-progress-loss #change-server:not(:disabled):not([aria-disabled=\"true\"]) {\n    background-color: var(--nx-gold)!important;\n    color: #242b2d!important;\n    border-color: var(--nx-gold)!important;\n}\nhtml.aio-game-slate #pop-progress-loss :is(.description,.pop-description) {\n    color: var(--nx-muted)!important;\n    text-shadow: none!important;\n}\nhtml.aio-game-slate #aio-server-lock-hint {\n    background-color: var(--nx-field)!important;\n    border-color: var(--nx-line)!important;\n}\n/* Optional DOM-based HUD nodes. Unmatched selectors are inert.\n   Canvas-rendered UI, health, progress values and item artwork are not overridden. */\nhtml.aio-game-slate :is(#leaderboard,#ranking-rank-container,#tooltip,#item-info,#item-tooltip,#upgrade-tooltip,#resource-display,#resources-display,#minimap-wrapper) {\n    background-color: rgba(34,44,51,.88)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 9px!important;\n    box-shadow: none!important;\n    color: var(--nx-fg)!important;\n    font-family: system-ui,Arial,sans-serif!important;\n    text-shadow: none!important;\n}\nhtml.aio-game-slate :is(#inventory,#inventory-container,#action-bar,#item-bar,#upgrade-container,#upgrade-menu) :is(.item-slot,.inventory-item,.action-bar-item,.upgrade-item) {\n    background-color: rgba(53,66,74,.86)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 7px!important;\n    box-shadow: none!important;\n}\nhtml.aio-game-slate :is(#inventory,#inventory-container,#action-bar,#item-bar,#upgrade-container,#upgrade-menu) :is(.item-slot,.inventory-item,.action-bar-item,.upgrade-item):is(.active,.selected,[aria-selected=\"true\"]) {\n    border-color: var(--nx-accent)!important;\n}\nhtml.aio-game-slate :is(#top-wrap-left,#top-wrap-right):not(.aio-home-side) {\n    background-color: rgba(34,44,51,.88)!important;\n    border-color: var(--nx-line)!important;\n    border-radius: 8px!important;\n    box-shadow: none!important;\n}\n";
            (document.head||document.documentElement).append(style);
        }
        if(!get('aio-hud-polish-style')){
            const polish=document.createElement('style');polish.id='aio-hud-polish-style';
            polish.textContent='html.aio-game-slate :is(#leaderboard,#leaderboard-container,#leaderboard-wrapper,#leaderboard-list,#kill-counter,#kills-counter,#age-bar,#age-bar-container,#xp-bar,#resource-container,#resources-container,#inventory,#inventory-container,#hotbar,#hotbar-container,#minimap-wrapper){border-color:#4c5a62!important;border-radius:8px!important;box-shadow:none!important;font-family:system-ui,Arial,sans-serif!important;text-shadow:none!important}html.aio-game-slate :is(#leaderboard,#leaderboard-container,#leaderboard-wrapper,#resources-container,#resource-container,#hotbar-container,#minimap-wrapper){background-color:rgba(34,44,51,.88)!important}html.aio-game-slate :is(#age-bar,#xp-bar){background-color:#35424a!important}html.aio-game-slate :is(#age-bar-fill,#xp-bar-fill,#age-progress){background-color:#92b5c7!important}html.aio-game-slate :is(#top-wrap-right,#game-top-right,#game-buttons) :is(button,[role="button"],.game-button){background-color:#35424a!important;border-color:#4c5a62!important;border-radius:7px!important;box-shadow:none!important}';
            (document.head||document.documentElement).append(polish);
        }
        if(!get('aio-hud-extra-style')){
            const extra=document.createElement('style');extra.id='aio-hud-extra-style';
            extra.textContent='html.aio-game-slate :is(#tooltip,#ui-tooltip,.ui-tooltip,#item-tooltip,#upgrade-tooltip,#item-info,#pop-pack-builder,#pop-confirmation) {background-color:#29333b!important;color:#e8eef0!important;border-color:#4c5a62!important;border-radius:9px!important;box-shadow:none!important;text-shadow:none!important;font-family:system-ui,Arial,sans-serif!important} html.aio-game-slate :is(#tooltip,#ui-tooltip,.ui-tooltip,#item-tooltip,#upgrade-tooltip,#item-info) :is(.title,.description,.header,.name){text-shadow:none!important;-webkit-text-stroke:0!important;font-family:system-ui,Arial,sans-serif!important} html.aio-game-slate #pop-pack-builder :is(button,select,input[type="text"],textarea){border-radius:6px!important;border-color:#4c5a62!important;font-family:system-ui,Arial,sans-serif!important;text-shadow:none!important}';
            (document.head||document.documentElement).append(extra);
        }
        document.documentElement.classList.toggle('aio-game-slate',!!cfg.gameTheme);
        if(!get('aio-hud-label-style')){
            const labels=document.createElement('style');labels.id='aio-hud-label-style';
            labels.textContent='html.aio-game-slate :is(#ping,#pinginner,#ping-count,#pingCount,#age-text,#age-value,#age-display,#choose-item,#choose-item-text,#boss-notification,#boss-message,#kill-notification,#kill-message,#game-notification){font-family:system-ui,Arial,sans-serif!important;font-weight:600!important;color:#e8eef0!important;text-shadow:none!important;-webkit-text-stroke:0!important} html.aio-game-slate :is(#boss-notification,#boss-message,#kill-notification,#kill-message,#game-notification){background-color:#29333b!important;border-color:#4c5a62!important;border-radius:8px!important} html.aio-game-slate :is(#xp-bar,#age-bar){background-color:#35424a!important;border-color:#4c5a62!important} html.aio-game-slate :is(#xp-bar-fill,#age-bar-fill,#age-progress){background-color:#e9a365!important}';
            (document.head||document.documentElement).append(labels);
        }
        updateHudVisibility();
    }


    // Clean homepage. Original elements and native event handlers remain intact.
    const homeVisibility = {
        showLogo: ['#logo'],
        showExtras: ['#landscape','#nav-discord','#discord-button','#nav-craft','#craft-link','#account-info','#account-container','#user-info','#top-wrap-right']
    };
    const shortcutNames={'nav-game':'Game','nav-profile':'Profile','nav-shop':'Shop','nav-skins':'Skins','nav-ranking':'Ranking','nav-quests':'Quests','nav-quest':'Quests','nav-missions':'Missions'};
    function setupHomeShortcuts(onHome){
        const root=document.documentElement;
        if(!root)return;
        if(!get('aio-shortcut-style')){
            const style=document.createElement('style');style.id='aio-shortcut-style';style.textContent="\nhtml.aio-shortcuts-slate .aio-native-shortcut{position:relative!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 1 auto!important;box-sizing:border-box!important;width:auto!important;min-width:76px!important;max-width:180px!important;height:38px!important;min-height:38px!important;padding:0 14px!important;margin:3px!important;overflow:hidden!important;background:#35424a!important;border:1px solid #53636c!important;border-radius:8px!important;box-shadow:none!important;text-shadow:none!important;font:0/1 system-ui,Arial,sans-serif!important;color:transparent!important;cursor:pointer!important;vertical-align:middle!important}\nhtml.aio-shortcuts-slate .aio-native-shortcut > *{opacity:0!important}\nhtml.aio-shortcuts-slate .aio-native-shortcut::after{content:attr(data-aio-shortcut);position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;color:#e8eef0;font:650 13px/1 system-ui,Arial,sans-serif;letter-spacing:.1px}\nhtml.aio-shortcuts-slate .aio-native-shortcut:hover{background:#40545c!important;border-color:#92b5c7!important}\nhtml.aio-shortcuts-slate .aio-native-shortcut:focus-visible{outline:2px solid #92b5c7!important;outline-offset:2px}\nhtml.aio-shortcuts-slate .aio-native-shortcut:is(.active,.selected,[aria-selected=true],[aria-current=page]){background:#40545c!important;border-color:#92b5c7!important}\nhtml.aio-shortcuts-slate .aio-native-shortcut-row{display:flex!important;align-items:center!important;justify-content:center!important;flex-wrap:wrap!important;gap:4px!important;max-width:94vw!important}\nhtml.aio-clean-home.aio-hide-navigation :is(#nav-game,#nav-profile,#nav-shop,#nav-skins,#nav-ranking,#nav-quests,#nav-quest,#nav-missions,.aio-quest-nav){display:none!important}\nhtml.aio-shortcuts-slate.aio-clean-home #nav-game{background:#40545c!important;border-color:#92b5c7!important}\n";
            (document.head||root).append(style);
        }
        root.classList.toggle('aio-shortcuts-slate',!!cfg.homeTheme&&!!cfg.cleanMenu&&onHome);
        if(!cfg.homeTheme||!cfg.cleanMenu||!onHome)return;
        const nodes=Object.entries(shortcutNames).map(([id,name])=>{
            const el=get(id);if(!el)return null;
            if(el.dataset.aioShortcut!==name)el.dataset.aioShortcut=name;
            el.classList.add('aio-native-shortcut');
            return el;
        }).filter(Boolean);
        // Reflow only a verified native navigation row, never the main menu.
        const parents=new Set(nodes.map(el=>el.parentElement).filter(Boolean));
        for(const parent of parents){
            const children=[...parent.children];
            if(children.length>=2&&children.every(el=>nodes.includes(el)))parent.classList.add('aio-native-shortcut-row');
        }
    }
    function setupCleanMenu(){
        const root=document.documentElement;
        if(!root)return;
        if(!get('aio-clean-menu-style')){
            const style=document.createElement('style');style.id='aio-clean-menu-style';
            style.textContent=[
                'html.aio-clean-home #homepage :is(#cross-promo,#bottom-wrap,#game-left-content-main,#game-right-content-main,#game-bottom-content,#left-content,#right-content,#shop-io-games,#google_play){display:none!important}',
                'html.aio-clean-home.aio-hide-navigation :is(#nav-game,#nav-profile,#nav-shop,#nav-skins,#nav-ranking,#nav-quests,#nav-quest,#nav-missions,.aio-quest-nav){display:none!important}',
                'html.aio-clean-home #homepage #game-content{justify-content:center!important}',
                'html.aio-clean-home #homepage #main-content{width:auto!important}',
                'html.aio-clean-home #homepage .background-img-play{display:none!important}',
                'html.aio-clean-home #homepage :is(#new-changelog,.new-changelog,.new-tag){visibility:hidden!important}',
                ...Object.entries(homeVisibility).map(([field,selectors])=>'html.aio-hide-'+field+' :is('+selectors.join(',')+'){display:none!important}'),
                'html.aio-clean-menu #homepage :is(#nav-profile,#nav-shop,#nav-skins,#nav-ranking,#nav-quests,#nav-quest,#nav-missions){border-radius:8px}',
                'html.aio-clean-menu #homepage :is(#nav-profile,#nav-shop,#nav-skins,#nav-ranking,#nav-quests,#nav-quest,#nav-missions):focus-visible{outline:2px solid #92b5c7;outline-offset:3px}'
            ].join('\n');
            (document.head||root).append(style);
        }
        root.classList.toggle('aio-clean-menu',!!cfg.cleanMenu);
        // Keep account and navigation accessible outside the homepage when in other screens.
        const home=get('homepage');
        const onHome=!!home&&visible(home);
        const play=get('play');
        const onMain=onHome&&(!play||visible(play));
        root.classList.toggle('aio-clean-home',!!cfg.cleanMenu&&onMain);
        root.classList.toggle('aio-hide-navigation',!!cfg.cleanMenu&&onMain&&!cfg.topNavigation);
        // Keep native navigation and the return-to-game control accessible
        // inside Shop, Profile, Skins and Ranking.
        for(const field of Object.keys(homeVisibility))root.classList.toggle('aio-hide-'+field,!!cfg.cleanMenu&&onMain&&!cfg[field]);
        setupHomeShortcuts(onHome);
        // Some builds use a different ID for the quest tab. Detect an exact label
        // only among native navigation elements, not the shop or other page content.
        if(home){
            const nav=home.querySelectorAll('[id^="nav-"]');
            for(const el of nav){
                if(/^(QUESTS?|MISSIONS?)$/i.test(el.textContent.trim())){
                    el.classList.add('aio-quest-nav');
                }
            }
        }
        if(!get('aio-clean-quest-style')){
            const style=document.createElement('style');style.id='aio-clean-quest-style';
            style.textContent='html.aio-clean-home.aio-hide-navigation .aio-quest-nav{display:none!important}';
            (document.head||root).append(style);
        }
    }

    // Home theme: style the actual native nodes; do not clone or relocate controls.
    function setupHomeTheme() {
        setupCleanMenu();
        const home=get('homepage');
        if(!home || !document.body)return;
        if(!get('aio-home-theme-style')){
            const style=document.createElement('style');style.id='aio-home-theme-style';
            style.textContent=`
            #homepage.aio-home-theme {
                --home-bg:#222c33;--home-field:#35424a;--home-line:#4c5a62;
                --home-text:#e8eef0;--home-muted:#aab8bf;--home-accent:#e9a365;
                background-color:rgba(22,31,34,.40)!important;
                backdrop-filter:blur(2px);
            }
            #homepage.aio-home-theme #main-content{background:transparent!important;box-shadow:none!important;border-color:transparent!important}
            #homepage.aio-home-theme #game-left-content-main,
            #homepage.aio-home-theme #game-right-content-main,
            #homepage.aio-home-theme #left-content,
            #homepage.aio-home-theme #right-content{background:transparent!important;border-color:transparent!important;box-shadow:none!important}
            #homepage.aio-home-theme #game-middle-main,
            #homepage.aio-home-theme .aio-home-card{
                background:var(--home-bg)!important;color:var(--home-text)!important;
                border:1px solid var(--home-line)!important;border-radius:16px!important;
                box-shadow:0 12px 32px rgba(0,0,0,.25)!important;
            }
            #homepage.aio-home-theme #nickname,
            #homepage.aio-home-theme #server-select,
            #homepage.aio-home-theme #play,
            #homepage.aio-home-theme .game-mode,
            #homepage.aio-home-theme #ffa-mode,
            #homepage.aio-home-theme #sandbox-mode,
            #homepage.aio-home-theme #battleroyale-mode{
                font-family:system-ui,Arial,sans-serif!important;
                text-shadow:none!important;border-radius:8px!important;
                border:1px solid var(--home-line)!important;box-shadow:none!important;
                box-sizing:border-box!important;transition:background-color .12s,border-color .12s;
            }
            #homepage.aio-home-theme #nickname{
                background:var(--home-field)!important;color:var(--home-text)!important;
                font-size:15px!important;font-weight:600!important;padding-left:12px!important;
                text-align:left!important;
            }
            #homepage.aio-home-theme #nickname::placeholder{color:var(--home-muted)!important}
            #homepage.aio-home-theme #server-select{
                background:var(--home-field)!important;color:var(--home-text)!important;
                font-size:13px!important;font-weight:650!important;padding-left:9px!important;
                text-shadow:none!important;
            }
            #homepage.aio-home-theme #server-select.aio-lock-inset{appearance:none!important;padding-right:var(--aio-lock-space,38px)!important;text-overflow:ellipsis}
            #homepage.aio-home-theme #server-select:disabled{opacity:1!important;cursor:not-allowed!important}
            #homepage.aio-home-theme #server-select option{background:#29333b;color:#e8eef0}
            #homepage.aio-home-theme #play{
                background:var(--home-accent)!important;color:#242b2d!important;
                font-weight:750!important;letter-spacing:.6px!important;
                border-color:#efb17c!important;
            }
            #homepage.aio-home-theme #play-text{font-family:system-ui,Arial,sans-serif!important;font-weight:750!important;font-size:28px!important;color:#242b2d!important;text-shadow:none!important;letter-spacing:1px!important;-webkit-text-stroke:0!important}
            #homepage.aio-home-theme #play:hover{background:#f2b681!important}
            #homepage.aio-home-theme .game-mode,
            #homepage.aio-home-theme #ffa-mode,
            #homepage.aio-home-theme #sandbox-mode,
            #homepage.aio-home-theme #battleroyale-mode{
                background:var(--home-field)!important;color:var(--home-muted)!important;
                font-size:13px!important;font-weight:650!important;letter-spacing:.1px!important;
            }
            #homepage.aio-home-theme :is(.game-mode,#ffa-mode,#sandbox-mode,#battleroyale-mode) *{
                font-family:system-ui,Arial,sans-serif!important;text-shadow:none!important;
                -webkit-text-stroke:0!important;color:inherit!important;
            }
            #homepage.aio-home-theme :is(.game-mode,#ffa-mode,#sandbox-mode,#battleroyale-mode):is(.dark-blue-button-3-active,.active,[aria-selected="true"],[aria-pressed="true"],.aio-mode-active){
                background:#40545c!important;color:#eef6f5!important;border-color:#92b5c7!important;
            }
            #homepage.aio-home-theme :is(.game-mode,#ffa-mode,#sandbox-mode,#battleroyale-mode):hover{border-color:#92b5c7!important}
            #homepage.aio-home-theme :is(#nickname,#server-select,#play,.game-mode):focus-visible{outline:2px solid #92b5c7!important;outline-offset:2px}
            #homepage.aio-home-theme #top-wrap-left,
            #top-wrap-left.aio-home-side,
            #homepage.aio-home-theme #top-wrap-right{border-radius:8px!important;background:rgba(34,44,51,.88)!important;border-color:#4c5a62!important;box-shadow:none!important}
            #aio-server-lock-home.aio-home-lock{
                border:1px solid #596a73!important;border-radius:6px!important;
                box-shadow:none!important;
            }
            #aio-server-lock-home.aio-home-lock[data-locked="true"]{background:#e9a365!important;box-shadow:none!important;border-color:#e9a365!important}
            #aio-server-lock-home.aio-home-lock[data-locked="false"]{background:#455861!important;box-shadow:none!important}
            #aio-server-lock-home.aio-home-lock svg{width:62%;height:62%}
            #aio-server-lock-home.aio-home-lock[data-locked="true"] svg g{stroke:#283238!important}
            #aio-server-lock-home.aio-home-lock[data-locked="false"] svg g{stroke:#29333b!important}
            #aio-home-brand{position:fixed;z-index:10000;display:none;pointer-events:none;text-align:center;color:#edf2f2;font:650 20px/1.2 system-ui,Arial,sans-serif;letter-spacing:3px;text-shadow:0 2px 8px #1e282d}
            #aio-home-brand small{display:block;color:#cad5d8;font:500 10px/1.5 system-ui,Arial,sans-serif;letter-spacing:1.6px;margin-top:3px}
            /* Polish: layout, native mode state, and accessible compact lock. */
            #homepage.aio-home-theme .aio-home-fields{display:grid!important;grid-template-columns:minmax(0,30fr) minmax(0,70fr)!important;gap:8px!important;align-items:center!important}
            #homepage.aio-home-theme .aio-home-fields > :is(#nickname,#server-select){width:100%!important;min-width:0!important;max-width:none!important;margin:0!important}
            #homepage.aio-home-theme #server-select{font-size:13px!important;font-weight:600!important;padding-left:9px!important;letter-spacing:0!important}
            #homepage.aio-home-theme #server-select.aio-lock-inset{padding-right:var(--aio-lock-space,31px)!important}
            #homepage.aio-home-theme #play-text{position:absolute!important;inset:0!important;margin:0!important;width:100%!important;height:100%!important;display:flex!important;align-items:center!important;justify-content:center!important;line-height:1!important;transform:none!important;padding:0!important;box-sizing:border-box!important}
            #homepage.aio-home-theme #play{position:relative!important}
            #homepage.aio-home-theme #event-mode{background:var(--home-field)!important;color:var(--home-muted)!important;font:650 13px system-ui,Arial,sans-serif!important;text-shadow:none!important;border:1px solid var(--home-line)!important;border-radius:8px!important;box-shadow:none!important}
            #homepage.aio-home-theme :is(.game-mode,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode).aio-mode-active,
            #homepage.aio-home-theme :is(.game-mode,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode).dark-blue-button-3-active{
                background:#40545c!important;color:#f0f5f6!important;border:1px solid #92b5c7!important;box-shadow:inset 0 -3px 0 #92b5c7!important
            }
            #homepage.aio-home-theme #event-mode *{color:inherit!important;text-shadow:none!important;-webkit-text-stroke:0!important;font-family:system-ui,Arial,sans-serif!important}
            #homepage.aio-home-theme .aio-home-icon,#top-wrap-left.aio-home-side{
                background:#29353d!important;border:1px solid #4c5a62!important;border-radius:9px!important;box-shadow:none!important;box-sizing:border-box!important;
            }
            #homepage.aio-home-theme .aio-home-icon img,#top-wrap-left.aio-home-side img{filter:grayscale(1) brightness(1.12)!important}
            #homepage.aio-home-theme .aio-home-icon:hover,#top-wrap-left.aio-home-side:hover{border-color:#92b5c7!important;background:#40545c!important}
            #aio-server-lock-home.aio-home-lock{border-radius:5px!important;border:1px solid #56656d!important}
            #aio-server-lock-home.aio-home-lock:focus-within{outline:none!important}
            #aio-server-lock-home.aio-home-lock:has(input:focus-visible){outline:2px solid #92b5c7!important;outline-offset:2px}
            #aio-server-lock-home.aio-home-lock input{outline:none!important}
            #aio-server-lock-home.aio-home-lock[data-locked="true"]{background:#dba16d!important;border-color:#dba16d!important}
            #aio-server-lock-home.aio-home-lock svg{width:72%;height:72%}
            #aio-home-brand{font-size:26px;letter-spacing:3.4px;line-height:1.05;font-weight:700}
            #aio-home-brand small{font-size:10px;letter-spacing:2px;margin-top:3px}
                        @media(prefers-reduced-motion:reduce){#homepage.aio-home-theme *{transition:none!important}}
            `;
            (document.head||document.documentElement).append(style);
        }
        home.classList.toggle('aio-home-theme',cfg.homeTheme);
        const select=get('server-select'), play=get('play'), nick=get('nickname');
        let card=get('game-middle-main');
        if(!card && select && play && nick){
            let el=select.parentElement;
            while(el && el!==home){if(el.contains(play)&&el.contains(nick)){card=el;break;}el=el.parentElement;}
            if(card)card.classList.add('aio-home-card');
        }
        const show=cfg.homeTheme&&visible(home)&&!visible(get('pop-ui'));
        const side=get('top-wrap-left');
        if(side)side.classList.toggle('aio-home-side',show);
        if(select){
            select.classList.toggle('aio-lock-inset',cfg.homeTheme);
            const h=select.offsetHeight;
            if(h>0)select.style.setProperty('--aio-lock-space',Math.round(h*.62)+8+'px');
            // Keep the native DOM and listeners; only change a verified two-control row.
            if(nick && select.parentElement===nick.parentElement && select.parentElement.children.length===2){
                select.parentElement.classList.toggle('aio-home-fields',cfg.homeTheme);
            }
            if(cfg.homeTheme){
                const fullName=select.selectedOptions?.[0]?.textContent?.trim();
                if(fullName)select.title=fullName;
            }
        }
        const modes=[...new Set(['ffa-mode','sandbox-mode','battleroyale-mode','event-mode'].map(get).filter(Boolean))];
        for(const mode of modes){
            const inferred=currentMode(select);
            const modeId=mode.id==='sandbox-mode'?'sandbox':mode.id==='ffa-mode'?'classic':'event';
            mode.classList.toggle('aio-mode-active',cfg.homeTheme&&inferred===modeId);
        }
        // Scope icon styling to small native clickable controls in side areas.
        if(show){
            const nodes=home.querySelectorAll('button,a,[role="button"],.nav-button,[class*="icon-button"],[class*="side-button"]');
            for(const el of nodes){
                if(el===play||el===select||modes.includes(el)||card?.contains(el))continue;
                const rect=el.getBoundingClientRect();
                if(rect.width>=22&&rect.width<=85&&rect.height>=22&&rect.height<=85)el.classList.add('aio-home-icon');
            }
        }
        let brand=get('aio-home-brand');
        if(!brand){
            brand=document.createElement('div');brand.id='aio-home-brand';
            brand.innerHTML='NEXUS<small>SPLOOP.IO</small>';brand.setAttribute('aria-hidden','true');
            document.body.append(brand);
        }
        const rect=card?.getBoundingClientRect();
        const showBrand=show&&rect&&rect.width>0&&rect.top>60&&cfg.cleanMenu&&!cfg.showLogo&&!cfg.topNavigation&&visible(play);
        brand.style.display=showBrand?'block':'none';
        if(showBrand){
            brand.style.left=rect.left+'px';brand.style.width=rect.width+'px';
            brand.style.top=Math.max(8,rect.top-46)+'px';
        }
    }

    // Server lock: native disabled control plus capture-phase guards.
    // The checkbox is anchored beside the original server-select, without moving it.
    const serverControls='#server-select,#change-server,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode';
    const lockOwned=new Map();
    let lockedSelection=null, lockedSelect=null;
    function setServerLock(value) {
        cfg.serverLock=!!value;
        lockedSelection=null; lockedSelect=null;
        save(); syncServerLock(); syncUI();renderServerList();
    }
    function syncServerLock() {
        const select=get('server-select'), home=get('homepage');
        let box=get('aio-server-lock-home');
        if (select && document.body && !box) {
            box=document.createElement('label');
            box.id='aio-server-lock-home';
            box.style.cssText='position:fixed;z-index:10001;display:none;align-items:center;justify-content:center;box-sizing:border-box;border:3px solid #20251b;border-radius:9px;cursor:pointer;pointer-events:auto;user-select:none;box-shadow:0 3px 0 #20251b;overflow:hidden;';
            const style=document.createElement('style');style.id='aio-native-lock-style';
            style.textContent='#aio-server-lock-home[data-locked="true"]{background:#e5823d;box-shadow:inset 0 -4px 0 #b85c2a,0 3px 0 #20251b!important}#aio-server-lock-home[data-locked="false"]{background:#00666a;box-shadow:inset 0 -4px 0 #00494b,0 3px 0 #20251b!important}#aio-server-lock-home:focus-within{outline:2px solid #f4edce;outline-offset:2px}#aio-server-lock-home svg{width:63%;height:63%;overflow:visible;pointer-events:none}#aio-server-lock-home .aio-open-lock,#aio-server-lock-home[data-locked="false"] .aio-closed-lock{display:none}#aio-server-lock-home[data-locked="false"] .aio-open-lock{display:block}';
            (document.head||document.documentElement).append(style);
            const check=document.createElement('input');
            check.type='checkbox';check.id='aio-server-lock-home-check';check.style.cssText='position:absolute;width:100%;height:100%;inset:0;margin:0;opacity:0;cursor:pointer;z-index:1;';
            check.setAttribute('aria-label','Lock server switching');
            check.addEventListener('change',()=>setServerLock(check.checked));
            const icon=document.createElement('span');icon.style.cssText='display:flex;align-items:center;justify-content:center;width:100%;height:100%;pointer-events:none;';
            icon.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><g stroke="#252820" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path class="aio-closed-lock" d="M9 15V10a7 7 0 0 1 14 0v5h-4v-5a3 3 0 0 0-6 0v5Z" fill="#f3eed9"/><path class="aio-open-lock" d="M9 15V10a7 7 0 0 1 14 0h-4a3 3 0 0 0-6 0v5Z" fill="#f3eed9"/><rect x="5.5" y="13" width="21" height="15" rx="3.5" fill="#f3eed9"/><path d="M16 19v4" fill="none" stroke-width="3.5"/></g></svg>';
            box.append(check,icon);document.body.append(box);
            // Keep game mouse handlers from seeing gestures on our independent control.
            for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend']) box.addEventListener(type,e=>e.stopPropagation());
        }
        if (box) {
            const check=box.querySelector('input');check.checked=cfg.serverLock;box.dataset.locked=String(cfg.serverLock);
            box.title=cfg.serverLock?'Server locked. Click the lock to unlock.':'Server unlocked. Click the lock to lock.';
            box.classList.toggle('aio-home-lock',cfg.homeTheme);
            const show=!!select&&visible(select)&&visible(home)&&!visible(get('pop-ui'))&&!!select.selectedOptions?.[0]?.textContent?.trim();
            box.style.display=show?'flex':'none';
            if(show){
                const rect=select.getBoundingClientRect();
                const size=Math.max(nxMobileIsTouch()?40:20,Math.round(rect.height*(cfg.homeTheme?.62:1)));
                box.style.width=size+'px';box.style.height=size+'px';
                const left=nxMobileIsTouch()?rect.right+5:cfg.homeTheme?rect.right-size-4:rect.right+5;
                box.style.left=Math.max(4,Math.min(left,innerWidth-size-4))+'px';
                box.style.top=Math.max(4,rect.top+(rect.height-size)/2)+'px';
            }
        }
        for(const [el,previous] of lockOwned){
            if(!cfg.serverLock||!el.isConnected){
                if(el.disabled===true)el.disabled=previous;
                lockOwned.delete(el);
            }
        }
        if(cfg.serverLock){
            if(select){
                if(lockedSelect!==select){lockedSelect=select;lockedSelection=select.value||null;}
                if(lockedSelection===null&&select.value)lockedSelection=select.value;
                if(!lockOwned.has(select))lockOwned.set(select,select.disabled);
                if(!select.disabled)select.disabled=true;
            }
            const yes=get('change-server');
            if(yes&&'disabled' in yes){
                if(!lockOwned.has(yes))lockOwned.set(yes,yes.disabled);
                if(!yes.disabled)yes.disabled=true;
            }
        }
        const warning=get('pop-progress-loss'),yes=get('change-server');
        if(warning&&yes&&warning.contains(yes)){
            let hint=get('aio-server-lock-hint');
            if(!hint){
                hint=document.createElement('div');hint.id='aio-server-lock-hint';
                hint.textContent='NEXUS · Server locked. Unlock it in the main menu to switch.';
                hint.style.cssText='font:600 12px/1.4 system-ui,Arial,sans-serif;color:#e3e9ec;background:#29333b;border:1px solid #47545d;border-radius:4px;padding:5px 8px;margin:6px auto 0;max-width:95%;text-align:center;pointer-events:none;text-shadow:none;';
                warning.append(hint);
            }
            hint.hidden=!cfg.serverLock;
            if(cfg.serverLock)yes.setAttribute('aria-disabled','true');
            else yes.removeAttribute('aria-disabled');
        }
    }
    function guardServer(e) {
        if(!cfg.serverLock)return;
        const target=e.target instanceof Element?e.target.closest(serverControls):null;
        if(!target)return;
        // Permit only our one startup selection event, never a confirmation click.
        if(!e.isTrusted&&!alive&&!opened&&target===preferredGesture&&(['sandbox-mode','ffa-mode','event-mode','battleroyale-mode','server-select'].includes(target.id)))return;
        if(e.type==='change'||e.type==='input'){
            if(target.id!=='server-select')return;
            // Do not block the site's initial server-list population.
            if(!e.isTrusted&&!alive)return;
            if(lockedSelection!==null&&[...target.options].some(o=>o.value===lockedSelection))target.value=lockedSelection;
        }
        consume(e);
    }
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','auxclick','touchstart','touchend','wheel','keydown','keyup','input','change']){
        window.addEventListener(type,guardServer,{capture:true,passive:false});
    }

    window.addEventListener('change',e=>{
        if(e.isTrusted&&!cfg.serverLock&&e.target?.id==='server-select')noteServerSwitch();
    },true);
    window.addEventListener('click',e=>{
        if(e.isTrusted&&!cfg.serverLock&&e.target instanceof Element&&e.target.closest('#change-server,#ffa-mode,#sandbox-mode,#event-mode,#battleroyale-mode'))noteServerSwitch();
    },true);

    // Physical 1: weapon swap. Physical 2: weapon swap plus synchronized spin.
    // Short taps retain the normal primary/secondary selection.
    const HOLD_ONE_THRESHOLD=180,HOLD_ONE_INTERVAL=50,HOLD_ONE_ACK_TIMEOUT=700;
    let holdOneDown=false,holdOneTimer=null,holdOneSocket=null,holdOneStarted=0;
    let holdOnePending=null,holdOneSlot=0,holdOneLastSent=0,holdOneCode=null;
    let holdOneManual=null,holdOneResumeAt=0;
    const holdOneWeaponIds=[null,null];
    let foodKeyDown=false,qOneDown=false;
    const isFoodItem=id=>id===10||id===12;
    const HOLD_MANUAL_SETTLE=100;
    const HOLD_SPIN_PERIOD=600,HOLD_SPIN_SEND_INTERVAL=50,HOLD_SPIN_PULSE_INTERVAL=85;
    let holdSpinActive=false,holdSpinFrame=null,holdSpinStarted=0,holdSpinBase=0,holdSpinLastSent=-Infinity;
    let holdSpinRestore=null,holdSpinMouse=null,holdSpinLastDirection=null;
    let holdSpinLastPulse=-Infinity,nativeAttackKind=19;
    const spinTau=2*Math.PI;
    function spinAngleBytes(angle){
        const normalized=((angle+Math.PI)%spinTau+spinTau)%spinTau;
        const value=Math.floor(normalized*65535/spinTau);
        return [value&255,(value>>8)&255];
    }
    function spinMouseAngle(point){
        return Math.atan2(point.y-innerHeight/2,point.x-innerWidth/2);
    }
    window.addEventListener('mousemove',e=>{
        if(e.isTrusted){holdSpinMouse={x:e.clientX,y:e.clientY};upgradeRememberPointer(holdSpinMouse);}
    },true);
    window.addEventListener('blur',()=>upgradeAimStop(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)upgradeAimStop(true);});
    // The local player is predicted from the real mouse, independently of
    // the server angle. Rotate only the local avatar's canvas transform.
    function spinVisualAngle(now=performance.now()){
        return holdSpinBase+(now-holdSpinStarted)*spinTau/HOLD_SPIN_PERIOD;
    }
    function spinAngleDiff(a,b){return Math.atan2(Math.sin(a-b),Math.cos(a-b));}
    function spinMatrixEqual(a,b){
        return Math.abs(a.a-b.a)<.0001&&Math.abs(a.b-b.b)<.0001&&Math.abs(a.c-b.c)<.0001&&Math.abs(a.d-b.d)<.0001&&Math.abs(a.e-b.e)<.0001&&Math.abs(a.f-b.f)<.0001;
    }
    // Separate gamepad rendering from the legacy physical Hold 2 renderer.
    // The local pivot is already translated by the native canvas renderer.
    // Never use the angle of a nearby remote entity as our own.
    function nxPadLocalPivot(matrix,W,H,own,others,prior,now,started){
        if(!own||W<=0||H<=0)return null;
        // The vast majority of world rotations are outside the local pivot.
        // Reject them before allocating arrays or doing square roots.
        const sx=matrix.a,sy=matrix.d;
        if(!(sx>=.05&&sx<=20&&sy>=.05&&sy<=20)||Math.abs(matrix.b)>sx*.002||Math.abs(matrix.c)>sy*.002)return null;
        const x=(matrix.e-W/2)/sx,y=(matrix.f-H/2)/sy,d2=x*x+y*y;
        if(!Number.isFinite(d2)||d2>8100)return null;
        const dx=prior?x-prior.x:0,dy=prior?y-prior.y:0;
        const follow=prior&&prior.started===started&&now-prior.at<=350&&dx*dx+dy*dy<=2304;
        if(d2>2025&&!follow)return null;
        const radius=Math.sqrt(d2)+8,limit=radius*radius,px=own.x+x,py=own.y+y;
        for(let i=0;i<others.length;i++){const p=others[i],a=p.x-px,b=p.y-py;if(a*a+b*b<=limit)return null;}
        // An untranslated transform can be the world origin or a HUD layer.
        if(Math.abs(matrix.e)<1&&Math.abs(matrix.f)<1)return null;
        return {x,y,at:now,started,follow};
    }
    function nxPadLocalRotation(nativeAngle,visual,track,animating){
        // Keep the calibrated idle orientation. During an attack apply the
        // change in the original rotation as a relative swing, rather than
        // replacing every native frame with the same absolute heading.
        const offset=track?.offset??Math.round(spinAngleDiff(nativeAngle,visual.base)/(Math.PI/2))*Math.PI/2;
        const nativeBase=animating&&Number.isFinite(track?.nativeBase)?track.nativeBase:nativeAngle;
        const swing=animating?spinAngleDiff(nativeAngle,nativeBase):0;
        return {angle:spinAngleDiff(visual.angle+offset+visual.offset+swing,0),offset,nativeBase,swing};
    }
    // Hold 1 follows the physical pointer locally while alternating weapons.
    // The existing Hold 2 spin and native network aim remain unchanged.
    function nxHoldMouseVisual(now){
        if(!holdOneDown||holdOneCode!=='Digit1'||holdSpinActive||holdOneSocket!==ws||
            !alive||document.hidden||!ownPosition||now-lastPlayerTick>1000||
            now-holdOneStarted<HOLD_ONE_THRESHOLD||holdOneManual||foodKeyDown||
            creatorPending||now<holdOneResumeAt||!holdSpinMouse||!aim)return null;
        const base=(aim[0]|(aim[1]<<8))*spinTau/65535-Math.PI;
        return {base,angle:base,started:holdOneStarted,offset:0,mouse:holdSpinMouse};
    }
    function nxHoldPointerAtPivot(mouse,canvas,matrix,fallback){
        const r=canvas.getBoundingClientRect();
        if(!(r.width>0&&r.height>0&&canvas.width>0&&canvas.height>0))return fallback;
        const dx=mouse.x-(r.left+matrix.e*r.width/canvas.width);
        const dy=mouse.y-(r.top+matrix.f*r.height/canvas.height);
        return dx*dx+dy*dy>9?Math.atan2(dy,dx):fallback;
    }
    function installLocalSpinRenderer(){
        const proto=window.CanvasRenderingContext2D?.prototype;
        if(!proto||proto.__nxLocalSpinInstalled||typeof proto.rotate!=='function')return;
        Object.defineProperty(proto,'__nxLocalSpinInstalled',{value:true});
        const rotate=proto.rotate,transform=proto.transform,modified=new WeakMap(),localTracks=new WeakMap(),padTracks=new WeakMap(),mouseTracks=new WeakMap();
        proto.rotate=function(angle){
            if(this.canvas?.id!=='game-canvas'||!Number.isFinite(angle))return rotate.call(this,angle);
            const prior=modified.get(this),padAim=upgradeVisualAim()||nxPadVisualAim(),mouseAim=padAim?null:nxHoldMouseVisual(performance.now());
            if(!holdSpinActive&&!padAim&&!mouseAim&&!prior)return rotate.call(this,angle);
            const matrix=this.getTransform();
            if(prior){
                // Support renderers that undo a rotation explicitly instead of
                // using save/restore. Never leave the world transform rotated.
                if(spinMatrixEqual(matrix,prior.after)){
                    if(Math.abs(spinAngleDiff(angle,-prior.native))<0.0001){
                        modified.delete(this);
                        return rotate.call(this,-prior.applied);
                    }
                    return rotate.call(this,angle);
                }
                modified.delete(this);
            }
            if(mouseAim&&!holdSpinActive){
                const now=performance.now(),previous=mouseTracks.get(this);
                const pivot=nxPadLocalPivot(matrix,this.canvas.width,this.canvas.height,ownPosition,playerDirections,previous,now,mouseAim.started);
                if(!pivot)return rotate.call(this,angle);
                const heading=nxHoldPointerAtPivot(mouseAim.mouse,this.canvas,matrix,mouseAim.base);
                const current=previous?.started===mouseAim.started?previous:null;
                const animating=attacking||autoAttacking;
                const result=nxPadLocalRotation(angle,{...mouseAim,angle:heading},current,animating);
                mouseTracks.set(this,{...pivot,offset:result.offset,nativeBase:result.nativeBase});
                const out=rotate.call(this,result.angle);
                modified.set(this,{native:angle,applied:result.angle,after:this.getTransform()});
                return out;
            }
            if(padAim&&!holdSpinActive){
                if(performance.now()-lastPlayerTick>1000)return rotate.call(this,angle);
                const now=performance.now(),previous=padTracks.get(this),pivot=nxPadLocalPivot(matrix,this.canvas.width,this.canvas.height,ownPosition,playerDirections,previous,now,padAim.started);
                if(!pivot)return rotate.call(this,angle);
                const animating=attacking||autoAttacking||!!nxPadState?.attackOwned||now-nxPadLastAttackAt<450;
                const current=previous?.started===padAim.started?previous:null;
                const result=nxPadLocalRotation(angle,padAim,current,animating);
                padTracks.set(this,{...pivot,offset:result.offset,nativeBase:result.nativeBase});
                const out=rotate.call(this,result.angle);
                modified.set(this,{native:angle,applied:result.angle,after:this.getTransform()});
                if(!padAim.upgrade){nxPadVisualStats.draws++;nxPadVisualStats.lastAt=now;nxPadVisualStats.lastNative=angle;nxPadVisualStats.lastApplied=result.angle;nxPadVisualStats.swing=result.swing;nxPadVisualStats.kind='rotate';}
                return out;
            }
            if(!holdSpinActive||!alive||!ownPosition||document.hidden)return rotate.call(this,angle);
            const started=holdSpinStarted;
            const scale=Math.hypot(matrix.a,matrix.b),now=performance.now();
            if(scale<0.05||now-lastPlayerTick>1000||
                Math.abs(matrix.b)>scale*0.001||Math.abs(matrix.c)>scale*0.001||
                matrix.a<=0||matrix.d<=0)return rotate.call(this,angle);
            const x=(matrix.e-this.canvas.width/2)/scale,y=(matrix.f-this.canvas.height/2)/scale;
            const centerDistance=Math.hypot(x,y),previous=localTracks.get(this);
            const recent=previous&&previous.started===started&&now-previous.at<=500;
            const step=recent?Math.hypot(x-previous.x,y-previous.y):Infinity;
            // Keep the identified local pivot across camera interpolation.
            const following=recent&&centerDistance<=110&&step<=72;
            if(centerDistance>32&&!following)return rotate.call(this,angle);
            const localDistance=following?Math.min(centerDistance,step):centerDistance;
            if(playerDirections.some(p=>Math.hypot(p.x-ownPosition.x-x,p.y-ownPosition.y-y)+12<localDistance))
                return rotate.call(this,angle);
            const mouse=holdSpinMouse?spinMouseAngle(holdSpinMouse):holdSpinBase;
            let pivotMouse=mouse;
            if(holdSpinMouse&&typeof this.canvas.getBoundingClientRect==='function'){
                const r=this.canvas.getBoundingClientRect();
                if(r.width>0&&r.height>0){
                    const px=r.left+matrix.e*r.width/this.canvas.width;
                    const py=r.top+matrix.f*r.height/this.canvas.height;
                    if(Math.hypot(holdSpinMouse.x-px,holdSpinMouse.y-py)>3)
                        pivotMouse=Math.atan2(holdSpinMouse.y-py,holdSpinMouse.x-px);
                }
            }
            const offsets=[spinAngleDiff(angle,mouse),spinAngleDiff(angle,pivotMouse)];
            // Native attacks can briefly render from the last transmitted
            // aim instead of the current pointer. Accept that direction too.
            if(aim&&aim.length===2){
                const nativeAim=(aim[0]|(aim[1]<<8))*spinTau/65535-Math.PI;
                offsets.push(spinAngleDiff(angle,nativeAim));
            }
            const nearest=offsets.map(offset=>({offset,cardinal:Math.round(offset/(Math.PI/2))*Math.PI/2}))
                .sort((a,b)=>Math.abs(spinAngleDiff(a.offset,a.cardinal))-Math.abs(spinAngleDiff(b.offset,b.cardinal)))[0];
            const error=Math.abs(spinAngleDiff(nearest.offset,nearest.cardinal));
            // Preserve a previously established orientation through short aim
            // disagreements instead of reverting to the mouse for one frame.
            let offset=nearest.cardinal;
            if(following){
                const sameLayer=offsets.some(v=>Math.abs(spinAngleDiff(v,previous.offset))<=1.05);
                if(attacking||autoAttacking||sameLayer||error>0.35)offset=previous.offset;
            }else if(error>0.35)return rotate.call(this,angle);
            localTracks.set(this,{x,y,at:now,offset,started});
            const applied=spinAngleDiff(spinVisualAngle(now)+offset,0);
            const result=rotate.call(this,applied);
            modified.set(this,{native:angle,applied,after:this.getTransform()});
            return result;
        };
        // Some Canvas renderers encode their rotation as a pure affine
        // transform rather than ctx.rotate(). Route only unit rotations
        // with zero translation through the same local-pivot guard.
        if(typeof transform==='function')proto.transform=function(a,b,c,d,e,f){
            if(this.canvas?.id!=='game-canvas'||!(Math.abs(e)<1e-8&&Math.abs(f)<1e-8&&Math.abs(a-d)<1e-6&&Math.abs(b+c)<1e-6&&Math.abs(a*a+b*b-1)<1e-6))return transform.apply(this,arguments);
            const pad=upgradeVisualAim()||nxPadVisualAim(),mouse=pad?null:nxHoldMouseVisual(performance.now());
            if((pad||mouse||holdSpinActive||modified.has(this))&&(Math.abs(b)>1e-8||Math.abs(a-1)>1e-8||!!pad||!!mouse||holdSpinActive)){
                const count=nxPadVisualStats.draws;
                const out=proto.rotate.call(this,Math.atan2(b,a));
                if(nxPadVisualStats.draws!==count)nxPadVisualStats.kind='transform';
                return out;
            }
            return transform.apply(this,arguments);
        };
    }
    function holdSpinRealDirection(){
        // Native angle bytes also support touch and alternate controls.
        return aim|| (holdSpinMouse?spinAngleBytes(spinMouseAngle(holdSpinMouse)):holdSpinRestore);
    }
    function holdSpinSendDirection(direction){
        if(!direction)return;
        send(13,...direction);
        holdSpinLastDirection=direction.slice();
    }
    // Experimental angle-independent attack pulses. Native controls are
    // retained as input state; the server receives short attack/stop pairs.
    function holdSpinPulse(now=performance.now(),force=false){
        if(creatorPending||!holdSpinActive||!holdOneAllowed()||ws!==holdOneSocket||(!attacking&&!autoAttacking))return;
        if(!force&&now-holdSpinLastPulse<HOLD_SPIN_PULSE_INTERVAL)return;
        const direction=holdSpinRealDirection()||spinAngleBytes(holdSpinBase);
        holdSpinLastPulse=now;
        try{
            send(19,...direction);
            send(18);
            holdSpinSendDirection(spinAngleBytes(spinVisualAngle(now)));
            holdSpinLastSent=now;
        }catch{stopHoldOne();}
    }
    function holdSpinBeforeNativePacket(p){
        const op=p[0];
        if(op===13&&p.length===3){
            aim=[p[1],p[2]];return false;
        }
        if(op===19||op===9){
            const started=!attacking;
            nativeAttackKind=op;attacking=true;
            if(p.length===3)aim=[p[1],p[2]];
            if(batchPending)batchPending.manual=true;
            holdSpinPulse(performance.now(),started);
            return false;
        }
        if(op===18||op===8){
            if(op===8&&p.length===3)aim=[p[1],p[2]];
            attacking=false;return false;
        }
        if(op===23){
            const was=autoAttacking;
            autoAttacking=p.length>1?!!p[1]:!autoAttacking;
            if(batchPending)batchPending.manual=true;
            if(autoAttacking)holdSpinPulse(performance.now(),!was&&!attacking);
            return false;
        }
        return true;
    }
    function stopHoldSpin(){
        const keepFood=!!(creatorPending&&!creatorPending.manual);
        if(holdSpinActive&&!keepFood)creatorCancelFood(true);
        const active=holdSpinActive;holdSpinActive=false;holdSpinLastDirection=null;holdSpinLastPulse=-Infinity;
        if(holdSpinFrame!==null){cancelAnimationFrame(holdSpinFrame);holdSpinFrame=null;}
        const restore=holdSpinRestore;holdSpinRestore=null;
        if(keepFood){if(document.hidden)attacking=false;return;}
        if(!active||!alive||ws!==holdOneSocket||ws?.readyState!==1||ws.bufferedAmount>=2048)return;
        const direction=aim||(holdSpinMouse?spinAngleBytes(spinMouseAngle(holdSpinMouse)):restore);
        try{
            if(direction){aim=direction;send(13,...direction);}
            // Restore native attack modes when leaving spin (including
            // temporary suspension for manual building).
            if(!blocked()){
                if(autoAttacking)send(23,1);
                if(attacking&&direction)send(nativeAttackKind,...direction);
            }else{
                attacking=false;
                if(autoAttacking)send(23,1);
            }
        }catch{}
    }
    function holdSpinTick(now){
        holdSpinFrame=null;
        if(!holdSpinActive)return;
        if(!holdOneDown||holdOneCode!=='Digit2'||!holdOneAllowed()||ws!==holdOneSocket){stopHoldOne();return;}
        holdSpinPulse(now);
        if(!holdSpinActive)return;
        if(now-holdSpinLastSent>=HOLD_SPIN_SEND_INTERVAL){
            try{holdSpinSendDirection(spinAngleBytes(spinVisualAngle(now)));}catch{stopHoldOne();return;}
            holdSpinLastSent=now;
        }
        if(holdSpinActive)holdSpinFrame=requestAnimationFrame(holdSpinTick);
    }
    function startHoldSpin(now){
        if(holdSpinActive)return;
        creatorCancelFood(true);
        holdSpinRestore=(aim||serverAim)?.slice()||null;
        holdSpinBase=holdSpinMouse?spinMouseAngle(holdSpinMouse):
            holdSpinRestore?((holdSpinRestore[0]|(holdSpinRestore[1]<<8))/65535*spinTau-Math.PI):0;
        holdSpinStarted=now;holdSpinLastSent=-Infinity;holdSpinLastDirection=null;holdSpinLastPulse=-Infinity;holdSpinActive=true;
        // Pause any sustained server attack already active before the hold.
        // Its logical state remains available to drive pulses and restoration.
        try{
            if(attacking){
                const direction=holdSpinRealDirection()||spinAngleBytes(holdSpinBase);
                if(nativeAttackKind===9)send(8,...direction);else send(18);
            }
            if(autoAttacking)send(23,0);
        }catch{stopHoldOne();return;}
        holdSpinTick(now);
    }
    function stopHoldOne(){
        stopHoldSpin();
        holdOneManual=null;holdOneResumeAt=0;
        holdOneWeaponIds.fill(null);
        holdOneDown=false;holdOneCode=null;holdOneSocket=null;holdOnePending=null;holdOneSlot=0;
        if(holdOneTimer!==null){clearTimeout(holdOneTimer);holdOneTimer=null;}
    }
    function holdOneAllowed(){
        return alive&&!blocked()&&!capture&&ws?.readyState===1&&ws.bufferedAmount<2048&&
            !Object.keys(bindings).some(k=>cfg[k]===(holdOneCode||'Digit1'));
    }
    function holdOneWeaponSlot(id){
        if(!Number.isInteger(id)||isFoodItem(id))return -1;
        const learned=holdOneWeaponIds.indexOf(id);
        return learned>=0?learned:inventory.slice(0,2).indexOf(id);
    }
    function holdOneResume(now,slot=-1){
        if(slot>=0)holdOneSlot=slot;
        holdOneManual=null;holdOnePending=null;
        holdOneResumeAt=now+HOLD_MANUAL_SETTLE;
    }
    function holdOneFoodKey(active,now=performance.now()){
        foodKeyDown=active;
        if(active){
            manualPriority(now);
            if(holdOneDown){holdOnePending=null;stopHoldSpin();}
        }else if(holdOneDown){holdOneResumeAt=Math.max(holdOneResumeAt,now+HOLD_MANUAL_SETTLE);}
    }
    function holdOneManualSelection(op,id,now=performance.now()){
        if(!holdOneDown)return;
        const weaponSlot=op===0?(id<2?id:-1):holdOneWeaponSlot(id);
        // Keep the first native weapon selection as the initial ACK target.
        // The game must process the real keydown to remember its last weapon.
        if(weaponSlot>=0&&holdOnePending?.nativeInitial&&weaponSlot===holdOnePending.slot){
            holdOnePending.snapshot=snapshot;holdOnePending.at=now;
            holdOneLastSent=now;return;
        }
        holdOnePending=null;
        if(weaponSlot>=0){holdOneResume(now,weaponSlot);return;}
        // Preserve the physical hold while a native construction is selected.
        const old=holdOneManual;
        const same=old&&old.op===op&&old.id===id;
        holdOneManual={op,id,used:false,attacking:false,at:now,snapshot,
            seenBuild:!!(same&&old.seenBuild),cancelRequested:!!same,
            weaponSamples:0,lastWeaponSnapshot:snapshot,weaponId:null};
        holdOneResumeAt=0;
        stopHoldSpin();
    }
    function holdOneObserveManual(now){
        const m=holdOneManual;
        if(!m||m.attacking||snapshot<=m.snapshot||snapshot===m.lastWeaponSnapshot||heldItem===null)return;
        m.lastWeaponSnapshot=snapshot;
        const slot=holdOneWeaponSlot(heldItem);
        if(slot<0){m.seenBuild=true;m.weaponSamples=0;m.weaponId=null;return;}
        if(!m.seenBuild&&!m.cancelRequested)return;
        if(m.weaponId===heldItem)m.weaponSamples++;
        else{m.weaponId=heldItem;m.weaponSamples=1;}
        // Two distinct server snapshots avoid mistaking an old weapon
        // snapshot immediately following a build selection for cancellation.
        if(m.weaponSamples>=2&&now-m.at>=HOLD_MANUAL_SETTLE)holdOneResume(now,slot);
    }
    function holdOneManualAttack(active,now=performance.now()){
        if(!holdOneDown||!holdOneManual)return;
        if(active){holdOneManual.used=true;holdOneManual.attacking=true;}
        else if(holdOneManual.used)holdOneResume(now);
    }
    function holdOneSelect(slot,now){
        noteSelection(0,slot,now);
        holdOnePending={slot,before:heldItem,snapshot,at:now};
        holdOneLastSent=now;
        try{send(0,slot);}catch{stopHoldOne();}
    }
    function holdOneAdvance(now=performance.now()){
        if(creatorPending||!holdOneDown)return;
        if(!holdOneAllowed()||ws!==holdOneSocket){stopHoldOne();return;}
        if(foodKeyDown)return;
        holdOneObserveManual(now);
        if(holdOneManual||now<holdOneResumeAt)return;
        // If a food snapshot arrives during a pending weapon swap, never
        // learn it as a weapon or overwrite the native food selection.
        if(isFoodItem(heldItem)){
            holdOnePending=null;
            holdOneManual={op:0,id:2,used:false,attacking:false,at:now,snapshot,
                seenBuild:true,cancelRequested:false,weaponSamples:0,lastWeaponSnapshot:snapshot,weaponId:null};
            stopHoldSpin();return;
        }
        if(holdOneCode==='Digit2'&&now-holdOneStarted>=HOLD_ONE_THRESHOLD)startHoldSpin(now);
        if(!holdOneDown)return;
        const p=holdOnePending;
        if(p){
            // The first selection can legitimately be a no-op (primary
            // already equipped). Subsequent selections require a changed ID.
            if(snapshot>p.snapshot&&heldItem!==null&&(p.initial||heldItem!==p.before)){
                holdOneSlot=p.slot;holdOneWeaponIds[p.slot]=heldItem;holdOnePending=null;
            }else if(now-p.at>=HOLD_ONE_ACK_TIMEOUT){
                // A manual action or delayed snapshot can invalidate an ACK.
                // Retain the physical hold and retry at the existing timeout.
                holdOneSelect(p.slot,now);if(holdOnePending)holdOnePending.initial=true;return;
            }else return;
        }
        if(now-holdOneStarted<HOLD_ONE_THRESHOLD||now-holdOneLastSent<HOLD_ONE_INTERVAL)return;
        holdOneSelect(1-holdOneSlot,now);
    }
    function holdOneTick(){
        holdOneTimer=null;
        holdOneAdvance();
        if(holdOneDown)holdOneTimer=setTimeout(holdOneTick,HOLD_ONE_INTERVAL);
    }
    function holdOneKeyDown(e){
        if(!e.isTrusted)return false;
        if(e.code!=='Digit1'&&e.code!=='Digit2')return false;
        // A second weapon key is a manual selection, not a transfer of the
        // original physical hold. Let the native game handle it.
        if(holdOneCode&&holdOneCode!==e.code)return false;
        if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!holdOneAllowed()||Object.keys(bindings).some(k=>cfg[k]===e.code)){
            stopHoldOne();return false;
        }
        if(e.repeat){
            if(holdOneDown){consume(e);return true;}
            return false;
        }
        if(!holdOneDown){
            holdOneDown=true;holdOneCode=e.code;holdOneSocket=ws;holdOneStarted=performance.now();
            holdOneSlot=e.code==='Digit2'?1:0;
            if(!foodKeyDown){
                holdOnePending={slot:holdOneSlot,before:heldItem,snapshot,at:holdOneStarted,initial:true,nativeInitial:true};
                holdOneLastSent=holdOneStarted;
            }
            if(holdOneDown)holdOneTimer=setTimeout(holdOneTick,HOLD_ONE_THRESHOLD);
            // Do not swallow the actual key: native healing restores the
            // weapon remembered by the game, not a packet-only selection.
            return false;
        }
        consume(e);return true;
    }

    window.addEventListener('keydown', e => {
        // Forward only the explicit native Hat Store shortcut without running
        // NEXUS's custom keyboard bindings on the same synthetic event.
        if(nxPadNativeShopEvents.has(e))return;
        if (capture) {
            consume(e); if (e.repeat) return;
            const field = capture; capture = null;
            if (!moveKeys.has(e.code) && !['ShiftLeft','ShiftRight','ControlLeft','ControlRight','AltLeft','AltRight','Tab'].includes(e.code) && !Object.keys(bindings).some(k => k !== field && cfg[k] === e.code)) {
                cfg[field] = e.code; save();
            }
            syncUI(); return;
        }
        if(e.isTrusted&&!e.repeat&&e.ctrlKey&&e.altKey&&!e.metaKey&&e.code==='KeyS'&&visible(get('pop-settings'))){
            consume(e);secretOpen();return;
        }
        if (editing()) {stopHoldOne();return;}
        if(e.isTrusted&&e.code==='KeyQ'&&alive&&!blocked()&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
            consume(e);
            if(!qOneDown&&!e.repeat){qOneDown=true;manualHealOnce();}
            return;
        }
        if(holdOneKeyDown(e))return;
        if (!e.repeat) {
            for (const k of Object.keys(actions)) {
                if (e.code !== cfg[k]) continue;
                if(k==='menuKey'&&nxPadShopHeld()){consume(e);return;}
                if (k === 'settingsKey' && ['hat-menu','clan-menu','pop-progress-loss'].some(id=>visible(get(id)))) return;
                consume(e); actions[k](); return;
            }
        }
        if (moveKeys.has(e.code) && !blocked()) {
            const first = !keys.has(e.code); keys.add(e.code);
            if (first) queueMicrotask(autoMill);
        }
    },true);
    window.addEventListener('keyup', e => {
        if(e.isTrusted&&e.code==='KeyQ'&&qOneDown){qOneDown=false;consume(e);return;}
        if(e.isTrusted&&e.code==='KeyQ'&&foodKeyDown)holdOneFoodKey(false);
        if(e.isTrusted&&e.code===holdOneCode)stopHoldOne();keys.delete(e.code);
    },true);
    window.addEventListener('mouseup',e=>{if(e.isTrusted&&e.button===0)holdOneManualAttack(false);},true);
    window.addEventListener('blur',stop);
    document.addEventListener('visibilitychange',()=>{stop();if(document.hidden)attacking=false;if(creatorDirectionState)creatorDirectionState.nativeDirty=true;});
    document.addEventListener('focusin',()=>{ if (editing()) stop(); });
    document.addEventListener('click', e => {
        if (!(e.target instanceof Element)) return;
        if (e.target.closest('#change-server')) stop();
        if (opened && e.target.closest('#top-wrap-left')) { consume(e); toggleSettings(); }
    },true);

    // Settings persistence: existing native inputs, plus all AIO preferences.
    let restoring = false;
    const restored = new WeakSet(),nxGlobalNativeTouched=new Set();
    let nxGlobalKeysTouched=false;
    // Pending public settings are applied only after the actual native
    // controls exist and have passed the same control/type checks.
    function nxGlobalNativeControl(el){
        if(!nativeInput(el)||!nxGlobalNativeId(el.id)||el.disabled)return false;
        const group=el.closest('[data-aio-group]');
        return (!group||['Graphics','Texture Packs','Keybinds','Audio','Sound','Controls','General','Gameplay','Interface','Language'].includes(group.dataset.aioGroup))&&
            (['checkbox','radio','range','number','color'].includes(el.type)||el.tagName==='SELECT');
    }
    function nxGlobalNativeSnapshot(publish=false){
        const values=publish?{}:{...nxGlobalNativeClean(cfg.native),...nxGlobalNativeClean(cfg.nativeGlobalPending)};
        for(const el of document.querySelectorAll('#pop-settings input[id],#pop-settings select[id]')){
            if(!nxGlobalNativeControl(el))continue;
            const value=el.type==='checkbox'||el.type==='radio'?el.checked:el.value;
            const clean=nxGlobalNativeValue(value);
            if(clean!==undefined)values[el.id]=clean;
        }
        return nxGlobalNativeClean(values);
    }
    function nxGlobalNativeApply(values,force=false){
        const clean=nxGlobalNativeClean(values);
        cfg.nativeGlobalPending={...nxGlobalNativeClean(cfg.nativeGlobalPending),...clean};
        restoreNative();
    }
    function nxGlobalNativeReady(){
        const pending=nxGlobalNativeClean(cfg.nativeGlobalPending);let changed=false;
        for(const [id,value] of Object.entries(pending)){
            const el=get(id);if(!el)continue;
            delete pending[id];changed=true;
            if(!nxGlobalNativeControl(el)||(el.type==='checkbox'||el.type==='radio')!==(typeof value==='boolean'))continue;
            if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===String(value)))continue;
            cfg.native[id]=value;restored.delete(el);
        }
        cfg.nativeGlobalPending=pending;
        return changed;
    }
    function nativeInput(el) { return el?.id && el.matches('input:not([type=password]),select') && el.closest('#pop-settings') && !el.closest('#aio-options'); }
    function storeNative(e) {
        if (restoring || !nativeInput(e.target)) return;
        const el = e.target;
        nxGlobalNativeTouched.add(el.id);
        if(cfg.nativeGlobalPending)delete cfg.nativeGlobalPending[el.id];
        if (el.type === 'radio') {
            get('pop-settings').querySelectorAll('input[type=radio]').forEach(r=>{ if (r.id && r.name===el.name){cfg.native[r.id]=r.checked;nxGlobalNativeTouched.add(r.id);if(cfg.nativeGlobalPending)delete cfg.nativeGlobalPending[r.id];} });
        } else cfg.native[el.id] = el.type==='checkbox' ? el.checked : el.value;
        save();
    }
    document.addEventListener('input',storeNative);
    document.addEventListener('change',storeNative);
    document.addEventListener('pointerdown',e=>{if(e.isTrusted&&e.target?.closest?.('#pop-settings [data-aio-group="Keybinds"]'))nxGlobalKeysTouched=true;},true);
    document.addEventListener('keydown',e=>{if(e.isTrusted&&e.target?.closest?.('#pop-settings [data-aio-group="Keybinds"]'))nxGlobalKeysTouched=true;},true);
    function restoreNative() {
        restoring = true;
        const globalChanged=nxGlobalNativeReady();
        try {
            for (const [id,val] of Object.entries(cfg.native)) {
                const el = get(id); if (!nativeInput(el) || restored.has(el)) continue;
                restored.add(el);
                if (el.type==='checkbox') { if (el.checked!==val) el.click(); }
                else if (el.type==='radio') { if (val && !el.checked) el.click(); }
                else if (el.value!==String(val)) { el.value=val; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }
            }
        } finally { restoring=false;if(globalChanged)save(); }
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
            if (group.id==='aio-options' || group.id==='aio-slate-nav' || group.id==='aio-slate-top' || group.dataset.aioGroup) continue;
            const header=[...group.children].find(el=>/^(Graphics|Texture Packs|Keybinds|Audio|Sound|Controls|General|Gameplay|Interface|Language)$/i.test(nxLangSourceText(el).trim()));
            if (header) collapseGroup(group,nxLangSourceText(header).trim(),header);
        }
    }
    function setText(el, value) { if (!el||el.textContent===value)return; const prior=el.childNodes?.length===1?nxLangOriginalText.get(el.firstChild):null; if(prior?.raw===value&&prior.shown===el.textContent)return; el.textContent=value; }
    function syncUI() {
        const root=get('aio-options'); if (!root) return;
        const check=root.querySelector('#aio-power'); if (check) check.checked=cfg.autoPowerMill;
        const pauseCheck=root.querySelector('#aio-pause-players'); if (pauseCheck) pauseCheck.checked=cfg.pauseForPlayers;
        upgradeSettingsSync(root);
        const arrowCheck=root.querySelector('#aio-player-arrow-toggle'); if (arrowCheck) arrowCheck.checked=cfg.showPlayerArrow;
        const lockCheck=root.querySelector('#aio-server-lock'); if (lockCheck) lockCheck.checked=cfg.serverLock;
        const themeCheck=root.querySelector('#aio-home-theme-toggle'); if(themeCheck)themeCheck.checked=cfg.homeTheme;
        const gameThemeCheck=root.querySelector('#aio-game-theme-toggle'); if(gameThemeCheck)gameThemeCheck.checked=cfg.gameTheme;
        for(const [id,field] of [["aio-clean-menu","cleanMenu"],["aio-top-navigation","topNavigation"],["aio-show-logo","showLogo"],["aio-show-extras","showExtras"]]){const input=root.querySelector('#'+id);if(input)input.checked=!!cfg[field];}
        const shortcutGroup=root.querySelector('[data-clean-dependent]');
        if(shortcutGroup){
            shortcutGroup.classList.toggle('aio-appearance-disabled',!cfg.cleanMenu);
            for(const input of shortcutGroup.querySelectorAll('input'))input.disabled=!cfg.cleanMenu;
        }
        const liveCheck=root.querySelector('#aio-live-servers-toggle'); if(liveCheck)liveCheck.checked=cfg.liveServers;
        const preferCheck=root.querySelector('#aio-prefer-frankfurt'); if(preferCheck)preferCheck.checked=cfg.preferFrankfurt;
        for(const [id,key] of [['aio-preferred-mode','preferredServerMode'],['aio-preferred-region','preferredServerRegion']]){const select=root.querySelector('#'+id);if(select){if(select.value!==cfg[key])select.value=cfg[key];select.disabled=!cfg.preferFrankfurt;}}
        const peerCheck=root.querySelector('#aio-nexus-peers');if(peerCheck)peerCheck.checked=!!cfg.nexusPeers;
        const yellowCheck=root.querySelector('#aio-peer-arrows');if(yellowCheck)yellowCheck.checked=!!cfg.showNexusPeerArrows;
        const bgCheck=root.querySelector('#aio-peer-background');if(bgCheck)bgCheck.checked=!!cfg.nexusBackground;

        const state=!secretAuthorized?'Locked':!cfg.autoPowerMill?'Disabled':!secretModule||typeof secretModule.runtime?.planPlacement!=='function'?'Waiting for private module':!alive?'Waiting for a match':!power?'Waiting for PowerMill upgrade':cfg.pauseForPlayers && nearby>0?'Paused · '+nearby+' nearby player(s)':cfg.pauseForPlayers && nearby===0 && waitingAfterPlayers()?'Paused · '+Math.max(0,(2000-(performance.now()-(clearSince??performance.now())))/1000).toFixed(1)+' s':playersBlocked()?'Waiting for player detection':(attacking||autoAttacking)?'Paused · attacking':effectiveMillCount()>=MILL_LIMIT?(millCount===null?'Estimated mill limit reached · awaiting counter':'PowerMill limit reached (8/8)'):restoreFault?'Paused · select a weapon manually':manualSelection||performance.now()<manualUntil?'Paused · manual selection':batchPending?'Waiting for placement confirmation':performance.now()<retryAt?'Paused · placement retry':!movement?'Waiting for movement':millLastTry&&ownPosition&&ownPosition.x===millLastTry.x&&ownPosition.y===millLastTry.y?'Waiting for next position':'Ready to place';
        setText(root.querySelector('#aio-status'),state);
        root.querySelectorAll('[data-aio-bind]').forEach(b=>setText(b,capture===b.dataset.aioBind?'Press a key':keyLabel(cfg[b.dataset.aioBind])));
    }
    // Authenticated extension loader and guarded shared gameplay capabilities.
    const SECRET_ENDPOINT='https://nexus-peer-relay.kurofunways.workers.dev/secret/';
    const SECRET_STORAGE='NEXUS.creator.session.v1';
    let secretAuthorized=false,secretBusy=false,secretEpoch=0;
    let secretModule=null,secretModuleScope=null,secretLastScan=null,secretModuleAttempt=null,secretModuleStatus='Waiting for private module',secretModuleRevision=0,secretModuleVersion='',secretModuleStaged=null,secretModuleQuietSince=null;
    let creatorLife=0,creatorFood=null,creatorUsedSnapshot=-1,creatorMode=null,creatorPending=null,creatorFoodResult='idle',creatorFoodSerial=0,creatorFoodResultAt=0,creatorFoodServer=null,creatorFoodServerAt=0,creatorClown=false,creatorLastEatAt=-Infinity;
    const creatorTiming={foreground:{n:0,total:0,maxLate:0,maxGap:0},background:{n:0,total:0,maxLate:0,maxGap:0}};
    let creatorTimingLast=null;
    let creatorPointerDispatch=null;
    // Dedicated, one-shot clock. No game state, credentials or packets
    // are sent to the worker. The main thread still validates every action.
    let creatorClock=null,creatorClockFailed=false,creatorClockSerial=0;
    // Versioned runtime interface for authenticated, hot-swappable healing modules.
    // The existing bridge remains responsible for authorization, life/socket
    // identity, inventory, server resources and one-shot packet validation.
    function creatorRuntimeInfo(job,scan=null){
        return Object.freeze({life:job.life,serial:job.serial,id:job.id,cost:job.cost,
            equippedAt:job.equippedAt,due:job.due,now:performance.now(),
            hidden:document.hidden,holdMs:creatorFoodHoldMs(),mode:creatorHealMode(),
            health:scan?.health??null,clown:creatorClown,heldItem,packetAge:performance.now()-lastPlayerTick});
    }
    function creatorRuntimeCall(name,args,fallback){
        const runtime=secretModule?.runtime;
        try{
            if(typeof runtime?.[name]!=='function')return fallback;
            const result=runtime[name](...args);
            return result===undefined?fallback:result;
        }catch{return fallback;}
    }
    function creatorRuntimeArm(job){
        if(job.manual)return;
        // An optional module may implement its own clock; built-in clocks
        // continue as independent fallbacks. Completion is always guarded.
        const finish=()=>creatorFinishFood(job,'runtime');
        const cancel=creatorRuntimeCall('schedule',[creatorRuntimeInfo(job),finish],null);
        if(typeof cancel==='function'){
            if(creatorPending===job)job.runtimeCancel=cancel;
            else try{cancel();}catch{}
        }
    }
    function creatorRuntimePacket(job,scan,now){
        if(!job||job.manual)return;
        if(!scan||creatorClown){creatorCancelFood(true);return;}
        const due=now>=job.due;
        const requested=creatorRuntimeCall('onSnapshot',[creatorRuntimeInfo(job,scan)],false)===true;
        if(due||requested)creatorFinishFood(job,'packet');
    }
    function creatorRuntimeHold(job){
        const fallback=creatorFoodHoldMs();
        if(job.manual)return fallback;
        const n=creatorRuntimeCall('holdDuration',[creatorRuntimeInfo(job)],fallback);
        return Number.isFinite(n)?Math.max(1,Math.min(200,Math.round(n))):fallback;
    }
    function creatorRuntimeRate(scan,now){
        if(typeof secretModule?.runtime?.consumptionBaseline!=='function')return false;
        const info={health:scan.health,now,hidden:document.hidden,mode:creatorHealMode(),holdMs:creatorFoodHoldMs(),
            lastEatAt:creatorLastEatAt,players:scan.directions.map(p=>({id:p.id,item:p.item,hat:p.hat,distance:p.distance}))};
        const fallback=creatorRuntimeCall('consumptionBaseline',[info],false)===true;
        const decision=creatorRuntimeCall('allowConsumption',[info,fallback],fallback);
        return typeof decision==='boolean'?decision:fallback;
    }
    function creatorGetClock(){
        if(creatorClock||creatorClockFailed)return creatorClock;
        let url=null;
        try{
            const source='let timer=null;self.onmessage=e=>{const m=e.data;clearTimeout(timer);timer=null;if(m&&m.type==="arm"){timer=setTimeout(()=>{timer=null;self.postMessage(m.ticket)},m.delay)}};';
            url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
            const worker=new Worker(url);
            creatorClock=worker;
            worker.onmessage=e=>{
                const job=creatorPending;
                if(job&&!job.manual&&job.clockTicket===e.data)creatorFinishFood(job,'worker');
            };
            worker.onerror=()=>{if(creatorClock===worker){creatorClock=null;creatorClockFailed=true;}worker.terminate();};
        }catch{creatorClockFailed=true;creatorClock=null;}
        finally{if(url)URL.revokeObjectURL(url);}
        return creatorClock;
    }
    function creatorArmClock(job){
        if(job.manual)return;
        const worker=creatorGetClock();if(!worker)return;
        job.clockTicket=++creatorClockSerial;
        try{worker.postMessage({type:'arm',ticket:job.clockTicket,delay:Math.max(0,Math.ceil(job.due-performance.now()))});}
        catch{creatorClockFailed=true;try{worker.terminate();}catch{}creatorClock=null;}
    }
    function creatorClearClock(job){
        clearTimeout(job.timer);
        const cancel=job.runtimeCancel;job.runtimeCancel=null;
        if(cancel)try{cancel();}catch{}
        if(job.clockTicket!==undefined){
            job.clockTicket=undefined;
            try{creatorClock?.postMessage({type:'cancel'});}catch{}
        }
    }
    function creatorTimingPacket(now,hidden){
        const mode=hidden?'background':'foreground',last=creatorTimingLast;
        if(last&&last.mode===mode&&now>=last.at){
            const gap=now-last.at,stat=creatorTiming[mode];
            stat.maxGap=Math.max(stat.maxGap,gap);
            if(gap>0&&gap<1000)stat.recentGap=stat.recentGap===undefined?gap:stat.recentGap*.8+gap*.2;
        }
        creatorTimingLast={mode,at:now};
    }
    function creatorTimingEat(job,now,hidden,source='tab'){
        const stat=creatorTiming[hidden||job.hidden?'background':'foreground'];
        const actual=Math.max(0,now-job.equippedAt);
        stat.n++;stat.total+=actual;stat.maxLate=Math.max(stat.maxLate,Math.max(0,now-job.due));
        stat.sources=stat.sources||{tab:0,worker:0,packet:0,runtime:0};stat.sources[source]=(stat.sources[source]||0)+1;
        if(actual<1000)stat.recentHold=stat.recentHold===undefined?actual:stat.recentHold*.8+actual*.2;
    }
    // Shared item transaction focus policy.
    function creatorBlocked(manual=false){
        return manual?blocked():automationBlocked();
    }
    function creatorFoodHoldMs(value=cfg.creatorFoodHoldMs){
        const n=Number(value);
        return value===undefined||value===null||value===''||!Number.isFinite(n)?95:Math.max(1,Math.min(200,Math.round(n)));
    }
    // Separate the food selection delay from the consumption rate.
    function creatorHealMode(value=cfg.creatorHealMode){
        return value==='frequency'?'frequency':'adaptive';
    }
    // Optional locally installed creator modules. No private policy is bundled.
    // Authenticated optional direction capability. The private module owns
    // all policy. Only direction packets are generated here; native attack
    // packets remain entirely user initiated.
    function creatorDirectionAllowed(){
        return !!(secretAuthorized&&secretModule&&alive&&ws?.readyState===1&&ws.bufferedAmount<2048&&
            !creatorPending&&!millJob&&!holdOneDown&&!holdSpinActive&&!qOneDown&&!foodKeyDown&&
            !nxPadState?.buildType&&!manualSelection&&!capture&&
            (document.hidden||!blocked())&&!automationBlocked()&&holdOneWeaponSlot(heldItem)>=0);
    }
    function creatorDirectionClear(restore=false){
        const previous=creatorDirectionState;creatorDirectionState=null;
        if(!restore||!previous||previous.socket!==ws||!creatorDirectionAllowed())return;
        // Restore the physical pointer, not the last synthetic target.
        let direction=aim;
        if(!document.hidden&&holdSpinMouse){
            const canvas=get('game-canvas'),rect=canvas?.getBoundingClientRect();
            if(rect?.width>0&&rect?.height>0){
                const x=holdSpinMouse.x-rect.left-rect.width/2,y=holdSpinMouse.y-rect.top-rect.height/2;
                if(Math.hypot(x,y)>3)direction=spinAngleBytes(Math.atan2(y,x));
                creatorDirectionNativeSync=true;
                try{canvas.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,cancelable:true,composed:true,view:window,clientX:holdSpinMouse.x,clientY:holdSpinMouse.y}));}catch{}
                finally{creatorDirectionNativeSync=false;}
            }
        }
        if(direction?.length===2)try{aim=direction.slice();send(13,...direction);}catch{}
    }
    function creatorDirectionActive(now,checkUi=true){
        const d=creatorDirectionState;
        if(!d||!secretAuthorized||d.module!==secretModule||d.socket!==ws||d.life!==creatorLife||
            now<d.at||now-d.at>1000||!alive||creatorPending||millJob||
            holdOneDown||holdSpinActive||qOneDown||foodKeyDown||nxPadState?.buildType||manualSelection||capture)return null;
        return !checkUi||creatorDirectionAllowed()?d:null;
    }
    function creatorDirectionFrame(scan,now){
        if(!scan||!creatorDirectionAllowed()||typeof secretModule.runtime?.direction!=='function'){
            creatorDirectionClear(false);return;
        }
        const players=scan.directions.map(p=>Object.freeze({id:p.id,angle:p.angle,distance:p.distance,item:p.item,hat:p.hat}));
        const angle=creatorRuntimeCall('direction',[Object.freeze({now,life:creatorLife,players:Object.freeze(players)})],null);
        if(!Number.isFinite(angle)||Math.abs(angle)>Math.PI){creatorDirectionClear(true);return;}
        const direction=spinAngleBytes(angle),prior=creatorDirectionActive(now,false);
        const changed=!prior||prior.direction[0]!==direction[0]||prior.direction[1]!==direction[1];
        const state={module:secretModule,socket:ws,life:creatorLife,at:now,angle,direction,
            sentAt:prior?.sentAt??-Infinity,nativeAt:prior?.nativeAt??-Infinity,nativeDirty:prior?.nativeDirty??true};
        creatorDirectionState=state;
        // The network direction is packet-driven, including in a hidden
        // tab. Do not rely on requestAnimationFrame or background timers.
        if(changed||now-state.sentAt>=120){
            try{send(13,...direction);state.sentAt=now;}catch{creatorDirectionClear(false);return;}
        }
        // Let the game render its own camera/avatar from its native pointer.
        // Never feed private angles through the gamepad canvas-rotation hook.
        // Do not generate any pointer events in a hidden document.
        if(!document.hidden&&(changed||state.nativeDirty||now-state.nativeAt>=200)){
            state.nativeDirty=false;
            creatorDirectionNativeSync=true;
            try{if(nxPadNativeAim(creatorDirectionPointer,angle,1))state.nativeAt=now;}
            catch{}finally{creatorDirectionNativeSync=false;}
        }
    }
    function creatorDirectionPacket(p,data,now){
        // Keep physical mouse input available for restoration. Only native
        // direction fields are replaced; never originate an attack packet.
        if(!p||p.length!==3||![13,9,19].includes(p[0]))return data;
        const d=creatorDirectionActive(now);if(!d)return data;
        if(p[0]===13&&!creatorDirectionNativeSync)d.nativeDirty=true;
        return new Uint8Array([p[0],...d.direction]);
    }
    function creatorFrame(scan,now){
        if(!secretAuthorized||!secretModule||!alive||!scan||creatorPending||qOneDown)return;
        const frame=snapshot,life=creatorLife,socket=ws;
        const timing=creatorTiming[document.hidden?'background':'foreground'];
        const detail={life,frame,now,health:scan.health,clown:scan.clown,food:creatorFood,foodResult:creatorFoodResult,foodSerial:creatorFoodSerial,foodResultAt:creatorFoodResultAt,foodServer:creatorFoodServer,foodServerAt:creatorFoodServerAt,runtimeApi:1,selfHat:scan.hat,holdMs:creatorFoodHoldMs(),hidden:document.hidden,packetGap:timing.recentGap||0,actualHold:timing.recentHold||0,mode:creatorMode||currentMode(),
            inventory:inventory.slice(),heldItem,players:scan.directions.map(p=>({id:p.id,item:p.item,hat:p.hat,distance:p.distance})),
            useItem:(id,cost)=>creatorRuntimeRate(scan,performance.now())&&creatorUseItem(id,cost,frame,life,socket)};
        try{secretModule.tick(detail,secretModuleScope?.api);}catch{secretDropCurrent();secretModuleSetStatus('Private module runtime error; retry Update Secret');}
    }
    function manualHealOnce(){
        const id=inventory.includes(12)?12:inventory.includes(10)?10:null;
        if(id===null)return false;
        return creatorUseItem(id,id===12?15:10,snapshot,creatorLife,ws,true);
    }
    // A native construction toggle may emit a weapon selection instead of
    // a build slot. Neither should interrupt an in-flight automatic Cookie.
    // Preserve the latest non-food selection; explicit food and upgrades
    // retain their original priority. Manual Q is unchanged.
    function creatorIsBuildSelection(p){
        if(!p||p.length!==2)return false;
        if(p[0]===0)return p[1]>=3&&p[1]<=12;
        return p[0]===2&&inventory.includes(p[1])&&!isFoodItem(p[1])&&holdOneWeaponSlot(p[1])<0;
    }
    function creatorIsDeferredSelection(p){
        if(!p||p.length!==2)return false;
        if(p[0]===0)return p[1]<=12&&p[1]!==2;
        return p[0]===2&&inventory.includes(p[1])&&!isFoodItem(p[1]);
    }
    function creatorQueueNativeSelection(job,p){
        if(!job||job.manual||!creatorIsDeferredSelection(p))return false;
        job.deferredSelection=[p[0],p[1]];
        noteSelection(p[0],p[1]);
        holdOneManualSelection(p[0],p[1]);
        return true;
    }
    function creatorManualConflict(manual){
        if(foodKeyDown||nxPadState?.buildType==='food')return true;
        const selection=holdOneManual;
        if(!selection)return false;
        return manual||!creatorIsBuildSelection([selection.op,selection.id]);
    }
    // Generic, opt-in native mouse input for an authorized item transaction.
    // The module chooses the input method; the host owns validation and cleanup.
    function creatorPointerTarget(){
        if(document.hidden||!document.hasFocus()||blocked()||automationBlocked()||
            attacking||autoAttacking||holdOneDown||holdSpinActive||qOneDown||foodKeyDown||
            capture||manualSelection||millJob||nxPadState?.attackOwned||nxPadState?.buildType)return null;
        const canvas=get('game-canvas'),point=holdSpinMouse;
        if(!canvas?.isConnected||!point||![point.x,point.y].every(Number.isFinite))return null;
        const r=canvas.getBoundingClientRect();
        if(!(r.width>0&&r.height>0)||point.x<r.left||point.x>=r.right||point.y<r.top||point.y>=r.bottom)return null;
        if(document.elementFromPoint(point.x,point.y)!==canvas)return null;
        return {canvas,x:point.x,y:point.y};
    }
    function creatorPointerPacket(socket,p,data){
        const tx=creatorPointerDispatch;
        if(!tx||tx.socket!==socket||socket.readyState!==1)return;
        // Only native direction, one use, and its matching release may pass
        // during our synchronous event dispatch. Do not rewrite an attack
        // heading, latch manual input state or originate a use packet here.
        const op=p[0];
        if(op===13&&p.length===3)return originalSend.call(socket,data);
        if((op===9||op===19)&&p.length===3&&!tx.sent&&(tx.phase==='down'||tx.phase==='click')){
            const result=originalSend.call(socket,data);
            tx.sent=true;tx.op=op;tx.direction=[p[1],p[2]];return result;
        }
        if(tx.sent&&!tx.released&&(op===8&&tx.op===9&&p.length===3||op===18&&tx.op===19&&p.length===1)){
            const result=originalSend.call(socket,data);tx.released=true;return result;
        }
    }
    function creatorDispatchPointer(job,target){
        if(!target||creatorPointerDispatch||!alive||!secretAuthorized||job.socket!==ws||
            job.life!==creatorLife||heldItem!==job.id||ws?.readyState!==1)return false;
        const tx={socket:ws,phase:'move',sent:false,released:false,op:null,direction:null};
        const {canvas,x,y}=target;
        const emit=(type,buttons)=>canvas.dispatchEvent(new MouseEvent(type,{
            bubbles:true,cancelable:true,composed:true,view:window,clientX:x,clientY:y,
            button:0,buttons,detail:type==='click'?1:0
        }));
        creatorPointerDispatch=tx;
        try{
            emit('mousemove',0);
            tx.phase='down';
            try{emit('mousedown',1);}finally{tx.phase='up';emit('mouseup',0);}
            tx.phase='click';emit('click',0);
        }catch{}finally{
            creatorPointerDispatch=null;
            // A native handler may omit its release; end any action we actually
            // observed before restoration, without synthesizing another use.
            if(tx.sent&&!tx.released&&ws===tx.socket&&ws.readyState===1){
                try{if(tx.op===9)send(8,...tx.direction);else send(18);}catch{}
            }
        }
        return tx.sent;
    }
    function creatorUseItem(id,cost,frame,life,socket,manual=false){
        if(creatorPending||(!manual&&(!secretAuthorized||creatorMode!=='sandbox'||creatorClown))||!alive||frame!==snapshot||life!==creatorLife||socket!==ws||
            (!manual&&creatorUsedSnapshot===frame)||creatorBlocked(manual)||(manual&&capture)||creatorManualConflict(manual)||millJob||
            ws?.readyState!==1||ws.bufferedAmount>=2048||!isFoodItem(id)||!inventory.includes(id)||
            !Number.isInteger(cost)||cost<1||creatorFood===null||creatorFood<cost||
            !Number.isInteger(heldItem)||isFoodItem(heldItem)||!inventory.includes(heldItem))return false;
        const inputMode=!manual&&creatorRuntimeCall('inputMethod',[],'packet')==='pointer'?'pointer':'packet';
        if(inputMode==='pointer'&&!creatorPointerTarget())return false;
        const direction=aim||serverAim;if(!direction)return false;
        const now=performance.now();
        const job={id,cost,restore:heldItem,life,socket,manual,inputMode,serial:creatorFoodSerial+1,direction:direction.slice(),timer:null,due:Infinity};
        creatorUsedSnapshot=frame;creatorPending=job;creatorFoodSerial++;creatorFoodResult='equipping';creatorFoodResultAt=now;manualPriority(now);
        try{
            if(!holdSpinActive&&autoAttacking)send(23,0);
            if(!holdSpinActive&&attacking&&nativeAttackKind===9)send(8,...direction);else send(18);
            send(2,id);
            job.equippedAt=performance.now();job.hidden=document.hidden;const delay=creatorRuntimeHold(job);job.due=job.equippedAt+delay;
            job.timer=setTimeout(()=>creatorFinishFood(job,'tab'),delay);
            creatorArmClock(job);
            creatorRuntimeArm(job);
            return true;
        }catch{creatorCancelFood(true);return false;}
    }
    function creatorRestoreFood(job){
        if(!alive||job.life!==creatorLife||job.socket!==ws||ws?.readyState!==1)return;
        const now=performance.now(),direction=aim||serverAim||job.direction;
        send(18);send(2,job.restore);
        const selection=job.deferredSelection;
        if(selection&&creatorIsDeferredSelection(selection)){
            // Restore the original item before the native slot selection,
            // so native toggle behavior sees its expected selection.
            send(...selection);
            noteSelection(...selection);
        }
        if(holdSpinActive){
            holdSpinSendDirection(spinAngleBytes(spinVisualAngle(now)));
            holdSpinLastPulse=now;holdSpinLastSent=now;
        }else{
            send(13,...direction);
            if(autoAttacking)send(23,1);
            if(attacking&&!document.hidden)send(nativeAttackKind,...direction);
        }
        if(holdOneDown){holdOnePending=null;holdOneResumeAt=Math.max(holdOneResumeAt,now+100);}
    }
    function creatorCancelFood(restore=true){
        const job=creatorPending;if(!job)return;
        creatorPending=null;creatorFoodResult='cancelled';creatorFoodResultAt=performance.now();creatorClearClock(job);
        if(!job.manual)creatorRuntimeCall('onResult',[creatorRuntimeInfo(job),{result:'cancelled'}],null);
        if(restore)try{creatorRestoreFood(job);}catch{}
    }
    function creatorFinishFood(job,source='tab'){
        if(creatorPending!==job)return;
        const remaining=job.due-performance.now();
        if(remaining>0){clearTimeout(job.timer);job.timer=setTimeout(()=>creatorFinishFood(job,'tab'),Math.ceil(remaining));return;}
        if((!job.manual&&(!secretAuthorized||!secretModule||creatorMode!=='sandbox'||creatorClown))||!alive||job.life!==creatorLife||job.socket!==ws||
            creatorBlocked(job.manual)||(job.manual&&capture)||creatorManualConflict(job.manual)||millJob||
            (!job.manual&&performance.now()-lastPlayerTick>1000)||
            ws?.readyState!==1||ws.bufferedAmount>=2048||!inventory.includes(job.id)||
            !inventory.includes(job.restore)||creatorFood===null||creatorFood<job.cost){
            creatorCancelFood(true);return;
        }
        let pointer=null;
        if(job.inputMode==='pointer'){
            pointer=creatorPointerTarget();
            if(!pointer){creatorCancelFood(true);return;}
            // Native input is only safe after the fresh movement state has
            // confirmed the selected item. Keep the existing clocks guarded
            // and stop waiting after a bounded interval.
            if(heldItem!==job.id){
                if(performance.now()-job.equippedAt<400){
                    clearTimeout(job.timer);job.timer=setTimeout(()=>creatorFinishFood(job,'tab'),25);return;
                }
                creatorCancelFood(true);return;
            }
        }
        creatorPending=null;creatorClearClock(job);
        try{
            if(job.inputMode==='pointer'){
                if(!creatorDispatchPointer(job,pointer)){
                    creatorFoodResult='cancelled';creatorFoodResultAt=performance.now();
                    if(!job.manual)creatorRuntimeCall('onResult',[creatorRuntimeInfo(job),{result:'cancelled'}],null);
                    return;
                }
            }else send(19,...(aim||serverAim||job.direction));
            creatorFood-=job.cost;creatorFoodResult='sent';creatorFoodResultAt=performance.now();creatorLastEatAt=creatorFoodResultAt;if(!job.manual){creatorTimingEat(job,creatorFoodResultAt,document.hidden,source);creatorRuntimeCall('onResult',[creatorRuntimeInfo(job),{result:'sent',source}],null);}
        }catch{creatorFoodResult='cancelled';creatorFoodResultAt=performance.now();}finally{try{creatorRestoreFood(job);}catch{}}
    }
    function secretToken(){try{return localStorage.getItem(SECRET_STORAGE)||'';}catch{return '';}}
    function secretStore(token){try{if(token)localStorage.setItem(SECRET_STORAGE,token);else localStorage.removeItem(SECRET_STORAGE);}catch{}}
    function secretModuleSetStatus(text){
        secretModuleStatus=text;
        const el=get('nx-creator-module-status');if(el&&el.textContent!==text)el.textContent=text;
    }
    // Versioned host for encrypted extensions. No private feature policy,
    // credential, raw socket or mutable game-state reference is exposed here.
    function secretGameState(){
        const scan=secretLastScan;
        return Object.freeze({life:creatorLife,frame:snapshot,now:performance.now(),alive,hidden:document.hidden,
            mode:creatorMode,health:scan?.health??null,clown:!!scan?.clown,heldItem,
            self:ownPosition?Object.freeze({...ownPosition,id:myId}):null,
            players:Object.freeze(playerDirections.map(p=>Object.freeze({...p}))),
            inventory:Object.freeze(inventory.slice()),food:creatorFood,wood,stone,
            attacking,autoAttacking,busy:!!(creatorPending||millJob||manualSelection)});
    }
    function secretGameplayPacket(packet,items){
        if(!Array.isArray(packet)||!packet.every(v=>Number.isInteger(v)&&v>=0&&v<=255))return false;
        const op=packet[0],value=packet[1];
        // Non-latching controls only. Use existing runtime callbacks for
        // healing/direction; held input needs a separately owned lifecycle.
        if(op===13)return packet.length===3;
        if(op===2)return packet.length===2&&items.includes(value);
        if(op===0)return packet.length===2&&value<=19;
        if(op===5)return packet.length===2&&value<=255;
        return false;
    }
    function secretCreateScope(){
        let disposed=false,scope;
        const cleanups=new Set(),handlers=new Map();
        const active=()=>!disposed&&secretAuthorized&&secretModuleScope===scope;
        const safe=fn=>{try{fn();}catch(e){console.warn('[NEXUS] Private extension callback failed',e?.name||'Error');}};
        function own(fn){
            if(typeof fn!=='function')throw TypeError('Expected cleanup function');
            if(disposed){safe(fn);return ()=>{};}
            cleanups.add(fn);
            return ()=>{if(cleanups.delete(fn))safe(fn);};
        }
        function listen(target,type,fn,options){
            if(disposed||!target?.addEventListener||typeof fn!=='function')return ()=>{};
            const wrapped=e=>{if(active())safe(()=>fn(e));};
            target.addEventListener(type,wrapped,options);
            return own(()=>target.removeEventListener(type,wrapped,options));
        }
        function timer(fn,ms,repeat=false){
            if(disposed||typeof fn!=='function'||!Number.isFinite(ms))return ()=>{};
            let release;
            const fire=()=>{if(!repeat)release?.();if(active())safe(fn);};
            const delay=Math.max(repeat?16:0,Math.min(2147483647,ms));
            const id=repeat?setInterval(fire,delay):setTimeout(fire,delay);
            release=own(()=>repeat?clearInterval(id):clearTimeout(id));
            return release;
        }
        function on(type,fn){
            if(disposed||!['snapshot','reset','packet'].includes(type)||typeof fn!=='function')return ()=>{};
            if(!handlers.has(type))handlers.set(type,new Set());
            const set=handlers.get(type);set.add(fn);
            return own(()=>set.delete(fn));
        }
        let lastSend=-Infinity,burst=0;
        function sendGameplay(packet){
            if(!active()||!secretGameplayPacket(packet,inventory)||!alive||!ownPosition||
                performance.now()-lastPlayerTick>1000||ws?.readyState!==1||ws.bufferedAmount>=2048||
                creatorPending||millJob||holdOneDown||qOneDown||foodKeyDown||manualSelection||capture||
                nxPadState?.buildType||blocked()||automationBlocked())return false;
            const now=performance.now();
            if(now-lastSend>=100){lastSend=now;burst=0;}if(burst>=4)return false;
            try{ws.send(new Uint8Array(packet));burst++;return true;}catch{return false;}
        }
        // One non-latching use of a confirmed, selected construction. Policy
        // belongs to the authenticated module, not to this capability.
        let lastUseAt=-Infinity,lastUseFrame=-1,lastUseLife=-1;
        function placeSelected(id){
            const now=performance.now();
            const costs={7:[20,5],9:[30,30],18:[30,30],20:[30,10]};
            const cost=costs[id];
            if(!active()||!Number.isInteger(id)||!cost||id!==heldItem||!inventory.includes(id)||
                !alive||!ownPosition||performance.now()-lastPlayerTick>250||
                ws?.readyState!==1||ws.bufferedAmount>=2048||creatorPending||millJob||
                holdOneDown||holdSpinActive||qOneDown||foodKeyDown||manualSelection||capture||
                attacking||autoAttacking||nxPadState?.attackOwned||blocked()||automationBlocked()||
                !Number.isFinite(wood)||!Number.isFinite(stone)||wood<cost[0]||stone<cost[1])return false;
            const direction=aim||serverAim;
            if(!direction||direction.length!==2||!direction.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return false;
            if(lastUseLife===creatorLife&&(now-lastUseAt<100||lastUseFrame===snapshot))return false;
            lastUseAt=now;lastUseFrame=snapshot;lastUseLife=creatorLife;
            try{
                send(19,...direction);
                send(18);
                // Leave the selected construction and native input state unchanged.
                manualUntil=Math.max(manualUntil,now+MANUAL_QUIET);
                return true;
            }catch{try{send(18);}catch{}return false;}
        }
        // Narrow preference and telemetry adapters; never expose cfg itself.
        const preferences=Object.freeze({
            read(key){
                if(disposed||!secretAuthorized)return null;
                if(key==='actionMode')return creatorHealMode();
                if(key==='actionDelay')return creatorFoodHoldMs();
                return null;
            },
            write(key,value){
                if(!active())return false;
                if(key==='actionMode'){if(!['adaptive','frequency'].includes(value))return false;cfg.creatorHealMode=value;}
                else if(key==='actionDelay'){if(!Number.isInteger(value)||value<1||value>200)return false;cfg.creatorFoodHoldMs=value;}
                else return false;
                save();return true;
            }
        });
        const telemetry=Object.freeze({action(){
            if(disposed||!secretAuthorized)return null;
            const copy=v=>Object.freeze({...v,sources:v.sources?Object.freeze({...v.sources}):undefined});
            return Object.freeze({foreground:copy(creatorTiming.foreground),background:copy(creatorTiming.background)});
        }});
        const api=Object.freeze({version:2,active,cleanup:own,listen,on,preferences,telemetry,
            timeout:(fn,ms)=>timer(fn,ms),interval:(fn,ms)=>timer(fn,ms,true),
            game:Object.freeze({state:()=>!disposed&&secretAuthorized?secretGameState():null,send:sendGameplay,placeSelected,inputMethods:Object.freeze(['packet','pointer'])})});
        scope={api,panel:null,has:type=>active()&&!!handlers.get(type)?.size,
            emit(type,value){if(!active())return;for(const fn of [...(handlers.get(type)||[])])if(active())safe(()=>fn(value));},
            dispose(){if(disposed)return;disposed=true;for(const fn of [...cleanups].reverse())if(cleanups.delete(fn))safe(fn);handlers.clear();scope.panel?.remove();scope.panel=null;}};
        return scope;
    }
    function secretDisposeModule(module,scope){
        try{if(typeof module?.dispose==='function')module.dispose(scope?.api);}catch{}
        scope?.dispose();
    }
    function secretDropCurrent(){
        creatorDirectionClear(true);
        const old=secretModule,scope=secretModuleScope;
        secretModule=null;secretModuleScope=null;secretModuleRevision=0;secretModuleVersion='';
        secretDisposeModule(old,scope);
    }
    function secretDropStaged(){
        const next=secretModuleStaged;secretModuleStaged=null;
        if(next)secretDisposeModule(next.module,next.scope);
    }
    function secretBuildModulePanel(module,scope){
        if(!secretAuthorized||!module||!scope)return null;
        if(scope.panel)return scope.panel;
        const section=document.createElement('div');section.dataset.nxPrivateModule='1';
        try{
            module.mount(section,scope.api);
            scope.panel=section;return section;
        }catch{section.remove();return null;}
    }
    function secretMountModule(section){
        if(!section||!secretAuthorized||!secretModuleScope)return false;
        const panel=secretBuildModulePanel(secretModule,secretModuleScope);
        if(!panel){secretModuleSetStatus('Private module UI error');return false;}
        if(panel.parentNode!==section)section.append(panel);
        return true;
    }
    const SECRET_RELEASE_ROOT='https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/';
    const SECRET_INITIAL_RELEASE={revision:8,version:'1.0.16',commit:'e20b500342240714671a3c68d2761b000e3e42f1'};
    function secretReleaseValid(r){
        return !!r&&Number.isSafeInteger(r.revision)&&r.revision>=1&&typeof r.version==='string'&&/^\d+\.\d+\.\d+$/.test(r.version)&&typeof r.commit==='string'&&/^[a-f0-9]{40}$/.test(r.commit);
    }
    function secretApplyStaged(){
        const next=secretModuleStaged;
        if(!secretAuthorized||!next)return false;
        if(next.revision<=secretModuleRevision){secretDropStaged();return false;}
        // Explicit updates can apply in a live match, but never interrupt
        // a food transaction or placement already owned by the old module.
        if(creatorPending||millJob)return false;
        if(!next.manual&&secretModule&&alive&&(secretModuleQuietSince===null||
            performance.now()-secretModuleQuietSince<2000||performance.now()-lastPlayerTick>1000))return false;
        const section=document.querySelector('#aio-options [data-aio-group="Secret"]');
        const panel=secretBuildModulePanel(next.module,next.scope);
        if(!panel){
            secretDropStaged();secretModuleSetStatus('Update UI failed; '+(secretModule?'previous module retained':'retry Update Secret'));return false;
        }
        try{if(section)section.append(panel);}catch{
            secretDropStaged();secretModuleSetStatus('Update UI failed; previous module retained');return false;
        }
        const old=secretModule,oldScope=secretModuleScope;
        creatorDirectionClear(true);
        secretModule=next.module;secretModuleScope=next.scope;
        secretModuleRevision=next.revision;secretModuleVersion=next.version;secretModuleStaged=null;
        secretDisposeModule(old,oldScope);
        secretModuleSetStatus('Private module '+next.version+' loaded (release '+next.revision+')');return true;
    }
    async function secretLoadModule(force=false){
        if(!secretAuthorized)return;
        if(secretModuleAttempt){if(force)secretModuleAttempt.manual=true;return;}
        if(secretModuleStaged){if(force)secretModuleStaged.manual=true;secretApplyStaged();if(secretModuleStaged)return;}
        const token=secretToken();if(!token)return;
        const attempt={manual:!!force};secretModuleAttempt=attempt;
        const current=()=>secretAuthorized&&secretModuleAttempt===attempt&&secretToken()===token;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
        const opts={cache:'no-store',credentials:'omit',signal:controller.signal};
        if(!secretModule||force)secretModuleSetStatus('Checking private module…');
        try{
            let release=null;
            try{
                const manifest=await fetch(SECRET_RELEASE_ROOT+'main/relay/creator-release.json?t='+Date.now(),opts);
                if(manifest.ok){const candidate=await manifest.json();if(secretReleaseValid(candidate))release=candidate;}
            }catch{}
            // Manual checks also verify a stale-looking raw CDN response
            // against the GitHub contents API. Only a higher revision wins.
            if(!controller.signal.aborted&&(!release||attempt.manual&&release.revision<=secretModuleRevision)){
                try{
                    const alternate=await fetch('https://api.github.com/repos/kurofunways-cpu/NEXUS/contents/relay/creator-release.json?ref=main&t='+Date.now(),
                        {...opts,headers:{Accept:'application/vnd.github.raw+json'}});
                    if(alternate.ok){const candidate=await alternate.json();if(secretReleaseValid(candidate)&&(!release||candidate.revision>release.revision))release=candidate;}
                }catch{}
            }
            if(!release){if(secretModule||controller.signal.aborted)throw Error('Release unavailable');release=SECRET_INITIAL_RELEASE;}
            if(!current())return;
            if(secretModule&&release.revision<=secretModuleRevision){
                if(attempt.manual)secretModuleSetStatus('Private module '+secretModuleVersion+' is up to date (release '+secretModuleRevision+')');return;
            }
            const r=await secretRequest('module',{token});
            if(!current())return;
            if(!r.ok||typeof r.key!=='string'||!/^[a-f0-9]{64}$/.test(r.key))throw Error('Private module access denied or unavailable');
            const raw=await fetch(SECRET_RELEASE_ROOT+release.commit+'/relay/creator-module.enc.json',opts);
            if(!raw.ok)throw Error('Private module unavailable');
            const b=await raw.json();
            if(b.format!==1||b.version!==release.version||typeof b.iv!=='string'||typeof b.ciphertext!=='string'||b.ciphertext.length>300000)throw Error('Invalid private module');
            const decode=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
            const key=await crypto.subtle.importKey('raw',Uint8Array.from(r.key.match(/../g),x=>parseInt(x,16)),{name:'AES-GCM'},false,['decrypt']);
            const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(b.iv),additionalData:new TextEncoder().encode('NEXUS.creator.module.v1')},key,decode(b.ciphertext));
            const source=await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
            if(!current())return;
            const scope=secretCreateScope();let module;
            try{
                module=new Function('api',source)(scope.api);
                if(!module||typeof module.mount!=='function'||typeof module.tick!=='function'||(module.runtime!=null&&(typeof module.runtime!=='object'||module.runtime.api!==1)))throw Error('Invalid module interface');
            }catch(e){secretDisposeModule(module,scope);throw e;}
            if(!current()){secretDisposeModule(module,scope);return;}
            secretModuleStaged={module,scope,manual:attempt.manual,revision:release.revision,version:b.version};
            if(!secretApplyStaged()&&secretModuleStaged)secretModuleSetStatus('Update '+b.version+' ready; '+(attempt.manual?'waiting for current action to finish':'waiting for a safe moment'));
        }catch(e){if(current())secretModuleSetStatus((secretModule?'Previous module retained: ':'Private module unavailable: ')+(e?.message||'unknown error'));}
        finally{clearTimeout(timer);if(secretModuleAttempt===attempt)secretModuleAttempt=null;}
    }
    function secretSetAuthorized(value){
        if(!value){if(millJob)cancelMill();if(creatorPending&&!creatorPending.manual)creatorCancelFood(true);secretDropCurrent();secretDropStaged();secretModuleAttempt=null;secretModuleStatus='Waiting for private module';}
        if(secretAuthorized!==value){secretAuthorized=value;if(!value&&cfg.slateTab==='secret')cfg.slateTab='automation';setup();}
        if(value){creatorGetClock();if(!secretModule)void secretLoadModule();}
    }
    async function secretRequest(action,payload){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
        try{
            const r=await fetch(SECRET_ENDPOINT+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!r.ok)return {ok:false,status:r.status};
            const data=await r.json();return {ok:data.ok===true,token:data.token,key:data.key};
        }finally{clearTimeout(timer);}
    }
    async function secretValidate(){
        const token=secretToken();if(!token||secretBusy)return;
        const epoch=secretEpoch;secretBusy=true;
        try{
            const r=await secretRequest('session',{token});
            if(epoch!==secretEpoch)return;
            if(!r.ok){if(r.status===401)secretStore('');secretSetAuthorized(false);return;}
            secretSetAuthorized(true);
        }catch{if(epoch===secretEpoch)secretSetAuthorized(false);}
        finally{secretBusy=false;}
    }
    async function secretLogout(){
        const token=secretToken();secretEpoch++;secretStore('');secretSetAuthorized(false);
        if(token)try{await secretRequest('logout',{token});}catch{}
    }
    function createSecretMillCard(){
        const card=document.createElement('div');card.className='aio-appearance-card';
        card.innerHTML='<div class="aio-appearance-title">Auto PowerMill</div><label class="aio-row">Enable Auto PowerMill <input id="aio-power" type="checkbox"></label><label class="aio-row">Pause near players <input id="aio-pause-players" type="checkbox"></label><div id="aio-status" role="status"></div>';
        card.querySelector('#aio-power').addEventListener('change',()=>toggleMill());
        card.querySelector('#aio-pause-players').addEventListener('change',e=>{if(!secretAuthorized)return;cfg.pauseForPlayers=e.target.checked;save();syncUI();});
        nxCompactHelp(card.querySelector('.aio-appearance-title'),'Automatically places PowerMills while moving. Requires unlocked Secret access.');
        return card;
    }
    function secretOpen(){
        if(secretAuthorized){cfg.slateTab='secret';setup();return;}
        if(get('aio-secret-dialog'))return;
        const d=document.createElement('dialog');d.id='aio-secret-dialog';
        d.style.cssText='color:#e3e9ec;background:#29333b;border:1px solid #596a73;border-radius:8px;padding:20px;max-width:90vw;z-index:2147483647;font:14px system-ui;';
        const form=document.createElement('form');form.innerHTML='<strong>Secret</strong><p>Creator access</p><input type="password" aria-label="Password" autocomplete="off" maxlength="128" required style="width:220px;max-width:70vw;padding:8px;"><p aria-live="polite" style="min-height:1em"></p><button type="submit">Unlock</button> <button type="button">Cancel</button>';
        const input=form.querySelector('input'),status=form.querySelector('[aria-live]'),button=form.querySelector('[type=submit]');
        form.querySelector('[type=button]').addEventListener('click',()=>d.close());
        d.addEventListener('close',()=>{input.value='';d.remove();});
        form.addEventListener('submit',async e=>{
            e.preventDefault();if(secretBusy){status.textContent='Checking session. Try again.';return;}secretBusy=true;button.disabled=true;
            const password=input.value;input.value='';status.textContent='Checking…';const epoch=secretEpoch;
            try{
                const r=await secretRequest('login',{password});
                if(epoch!==secretEpoch)return;
                if(r.ok&&typeof r.token==='string'&&/^[a-f0-9]{64}$/.test(r.token)){
                    secretStore(r.token);secretSetAuthorized(true);cfg.slateTab='secret';setup();if(d.open)d.close();
                }else status.textContent=r.status===429?'Too many attempts. Try later.':r.status===503||r.status===404?'Server not configured.':'Access denied.';
            }catch{status.textContent='Server unavailable.';}
            finally{secretBusy=false;button.disabled=false;}
        });
        d.append(form);document.body.append(d);d.showModal();input.focus();
    }
    // Slate: keep native controls in their existing DOM locations.
    const labels = {'Graphics':'Graphics','Texture Packs':'Texture Packs','Keybinds':'Game keybinds','Audio':'Audio','Sound':'Sound','Controls':'Controls','General':'General','Gameplay':'Gameplay','Interface':'Interface','Language':'Language'};
    const NX_SETTINGS_DESIGN="\nhtml #pop-settings#pop-settings.aio-slate-panel{\n --sl-bg:#17232e;--sl-fg:#edf3f7;--sl-accent:#83c9e6;--sl-line:#344b5c;\n --nx-ui-card:#223442;--nx-ui-muted:#b8cbd7;\n box-sizing:border-box!important;width:var(--nx-settings-width,min(1060px,94vw))!important;\n height:var(--nx-settings-height,min(780px,90vh))!important;\n min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;\n position:relative!important;inset:auto!important;margin:0!important;padding:0!important;\n transform:none!important;scale:none!important;zoom:var(--nx-settings-zoom,1)!important;\n flex:none!important;overflow:hidden!important;border-radius:16px!important;\n background:var(--sl-bg)!important;border:1px solid #405769!important;box-shadow:0 12px 40px #0006!important;\n font:16px/1.45 system-ui,Arial,sans-serif!important;color:var(--sl-fg)!important;\n -webkit-text-size-adjust:100%;text-size-adjust:100%;animation:none!important;\n}\nhtml #pop-settings#pop-settings.aio-slate-panel>.aio-slate-content,\nhtml #pop-settings#pop-settings.aio-slate-panel.aio-slate-content:not([style*=\"display: none\"]):not([hidden]){\n display:grid!important;grid-template-columns:clamp(142px,19%,196px) minmax(0,1fr);\n grid-template-rows:58px minmax(0,1fr);gap:0!important;align-content:stretch!important;\n box-sizing:border-box!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;\n min-width:0!important;min-height:0!important;padding:0!important;overflow:hidden!important;\n background:var(--sl-bg)!important;font:16px/1.45 system-ui,Arial,sans-serif!important;\n}\nhtml #pop-settings#pop-settings.aio-slate-panel.aio-slate-content[style*=\"display: none\"]{display:none!important}\nhtml #pop-settings#pop-settings.aio-slate-panel.aio-slate-content:not([style*=\"display: none\"]):not([hidden]){width:var(--nx-settings-width,min(1060px,94vw))!important;height:var(--nx-settings-height,min(780px,90vh))!important}\nhtml #pop-settings#pop-settings #aio-slate-top{\n grid-area:1/1/2/3;position:relative!important;inset:auto!important;margin:0!important;\n box-sizing:border-box!important;min-height:0!important;height:auto!important;display:flex!important;\n align-items:center;justify-content:space-between;padding:0 18px!important;\n background:#1d2c38;border-bottom:1px solid var(--sl-line);z-index:2;\n}\nhtml #pop-settings#pop-settings #aio-slate-top strong{font:800 21px/1.1 system-ui!important;letter-spacing:1.6px;color:#eaf5fa}\nhtml #pop-settings#pop-settings #aio-slate-top button{width:44px!important;height:44px!important;min-height:44px!important;background:#293e4d!important;border:1px solid #496171!important;border-radius:10px!important;font:26px/1 system-ui!important;color:#edf3f7!important;padding:0!important}\nhtml #pop-settings#pop-settings #aio-slate-nav{\n grid-area:2/1/3/2;position:relative!important;inset:auto!important;\n width:auto!important;max-width:none!important;min-width:0;min-height:0;display:flex!important;flex-direction:column!important;\n padding:12px 10px!important;gap:7px!important;margin:0!important;border:0!important;border-right:1px solid var(--sl-line)!important;\n overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain;touch-action:pan-y;\n background:#1b2a36!important;box-sizing:border-box;scrollbar-width:thin;\n}\nhtml #pop-settings#pop-settings #aio-slate-nav button{\n flex:0 0 auto;min-height:44px!important;padding:10px 12px!important;font:600 15px/1.3 system-ui!important;\n border:1px solid transparent!important;border-radius:9px!important;white-space:normal!important;text-align:left!important;\n color:#c3d4de!important;background:transparent!important;box-shadow:none!important;\n}\nhtml #pop-settings#pop-settings #aio-slate-nav button.aio-active{\n color:#edfaff!important;background:#29485b!important;border-color:#5387a3!important;box-shadow:inset 3px 0 #83c9e6!important;\n}\nhtml #pop-settings#pop-settings .aio-slate-content>:not(#aio-slate-top):not(#aio-slate-nav),\nhtml #pop-settings#pop-settings.aio-slate-content>:not(#aio-slate-top):not(#aio-slate-nav){\n grid-area:2/2/3/3;min-height:0!important;min-width:0!important;width:auto!important;max-width:none!important;\n height:auto!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;\n margin:0!important;padding:16px 18px!important;box-sizing:border-box!important;align-self:stretch;\n overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:#65879a #17232e;\n}\nhtml #pop-settings#pop-settings .aio-slate-hidden,html #pop-settings#pop-settings [hidden]{display:none!important}\nhtml #pop-settings#pop-settings #aio-options section{margin:0 0 12px!important;min-width:0}\nhtml #pop-settings#pop-settings .aio-heading{font:700 17px/1.35 system-ui!important;padding:12px 2px!important;min-height:44px}\nhtml #pop-settings#pop-settings .aio-row{font:500 15px/1.4 system-ui!important;min-height:46px!important;gap:10px!important;padding:9px 5px!important;border-bottom:1px solid #344b5c66;box-sizing:border-box}\nhtml #pop-settings#pop-settings .aio-row:last-child{border-bottom:0}\nhtml #pop-settings#pop-settings .aio-appearance-card,html #pop-settings#pop-settings .aio-community-editor{\n background:var(--nx-ui-card)!important;border:1px solid var(--sl-line)!important;border-radius:12px!important;padding:12px!important;\n}\nhtml #pop-settings#pop-settings .aio-appearance-title,html #pop-settings#pop-settings .aio-appearance-copy strong{font:650 16px/1.4 system-ui!important;color:var(--sl-fg)!important}\nhtml #pop-settings#pop-settings :is(.aio-appearance-desc,.aio-hat-selected,.nx-help-text,#aio-status,#aio-auto-hat-status,#aio-peer-status,#aio-peer-detail){font:500 13px/1.5 system-ui!important;color:var(--nx-ui-muted)!important}\nhtml #pop-settings#pop-settings .aio-skin-heading{font:750 21px/1.25 system-ui!important;margin:2px 0 14px!important}\nhtml #pop-settings#pop-settings :is(.aio-bind,.aio-skin-tab,.aio-community-input,select){\n font:600 14px/1.35 system-ui!important;min-height:42px!important;box-sizing:border-box;\n background:#293e4d!important;border:1px solid #496171!important;border-radius:9px!important;color:var(--sl-fg)!important;padding:8px 12px!important;\n}\nhtml #pop-settings#pop-settings :is(.aio-skin-tab,[data-nx-pad-bind])[aria-pressed=true]{background:#315c73!important;border-color:#83c9e6!important;color:#f4fcff!important}\nhtml #pop-settings#pop-settings button:focus-visible,html #pop-settings#pop-settings input:focus-visible,html #pop-settings#pop-settings select:focus-visible{outline:2px solid #83c9e6!important;outline-offset:2px}\nhtml #pop-settings#pop-settings #aio-options input[type=checkbox]{width:46px!important;min-width:46px!important;height:28px!important;border-radius:20px!important;background:#465a6a!important;flex:none}\nhtml #pop-settings#pop-settings #aio-options input[type=checkbox]:after{width:20px!important;height:20px!important;left:3px!important;top:3px!important;background:#e6f0f5!important}\nhtml #pop-settings#pop-settings #aio-options input[type=checkbox]:checked{background:#5095b5!important;border-color:#83c9e6!important}\nhtml #pop-settings#pop-settings #aio-options input[type=checkbox]:checked:after{left:21px!important;background:#f4fcff!important}\nhtml #pop-settings#pop-settings .aio-skin-tabs{display:flex;gap:8px!important;flex-wrap:wrap!important;padding:0 0 10px!important;margin:12px 0!important}\nhtml #pop-settings#pop-settings .aio-skin-tabs[hidden]{display:none!important}\nhtml #pop-settings#pop-settings .aio-skin-grid{\n grid-template-columns:repeat(auto-fill,minmax(min(100%,132px),1fr))!important;gap:10px!important;\n max-height:none!important;overflow:visible!important;margin:10px 0!important;padding:2px!important;\n}\nhtml #pop-settings#pop-settings .aio-skin-card,html #pop-settings#pop-settings .aio-community-tile{\n min-height:128px!important;border-radius:12px!important;padding:12px 8px!important;background:var(--nx-ui-card)!important;\n border:1px solid var(--sl-line)!important;color:var(--sl-fg)!important;font:600 13px/1.35 system-ui!important;overflow-wrap:anywhere;\n}\nhtml #pop-settings#pop-settings .aio-skin-tile>.aio-skin-card{padding-top:38px!important}\nhtml #pop-settings#pop-settings .aio-skin-card.aio-skin-active{background:#28485c!important;border-color:#83c9e6!important;box-shadow:inset 0 0 0 1px #83c9e6!important}\nhtml #pop-settings#pop-settings :is(.aio-skin-card,.aio-community-tile) img{width:72px!important;height:72px!important;object-fit:contain}\nhtml #pop-settings#pop-settings .aio-skin-copy{width:36px!important;height:36px!important;min-width:36px!important;min-height:36px!important;border-radius:8px!important;font:700 16px/1 system-ui!important}\nhtml #pop-settings#pop-settings .aio-community-toolbar{gap:8px!important;flex-wrap:wrap!important}\nhtml #pop-settings#pop-settings .aio-community-slider{font:600 14px/1.4 system-ui!important;gap:7px!important}\nhtml #pop-settings#pop-settings .aio-community-controls{gap:12px!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))!important}\nhtml #pop-settings#pop-settings .aio-community-preview{max-width:100%;height:auto!important;aspect-ratio:1}\nhtml #pop-settings#pop-settings .nx-help-button{width:30px!important;height:30px!important;min-width:30px!important;font:700 14px system-ui!important}\nhtml #pop-settings#pop-settings.nx-settings-compact :is(.aio-bind,.aio-skin-tab,.aio-community-input,select){min-height:44px!important;font-size:15px!important}\nhtml #pop-settings#pop-settings.nx-settings-compact .aio-row{font-size:16px!important;min-height:48px!important}\nhtml #pop-settings#pop-settings.nx-settings-compact .aio-skin-copy{width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important}\nhtml #pop-settings#pop-settings.nx-settings-compact .aio-skin-tile>.aio-skin-card{padding-top:48px!important}\nhtml #pop-settings#pop-settings.nx-settings-compact .nx-help-button{width:36px!important;height:36px!important;min-width:36px!important}\nhtml #pop-settings#pop-settings.nx-settings-compact input[type=range]{min-height:40px!important;touch-action:pan-y}\nhtml #pop-settings#pop-settings.nx-settings-stacked>.aio-slate-content,\nhtml #pop-settings#pop-settings.nx-settings-stacked.aio-slate-content:not([style*=\"display: none\"]):not([hidden]){grid-template-columns:minmax(0,1fr);grid-template-rows:54px 58px minmax(0,1fr)}\nhtml #pop-settings#pop-settings.nx-settings-stacked #aio-slate-top{grid-area:1/1/2/2}\nhtml #pop-settings#pop-settings.nx-settings-stacked #aio-slate-nav{grid-area:2/1/3/2;flex-direction:row!important;overflow-x:auto!important;overflow-y:hidden!important;touch-action:pan-x;border-right:0!important;border-bottom:1px solid var(--sl-line)!important;padding:6px 8px!important;gap:5px!important}\nhtml #pop-settings#pop-settings.nx-settings-stacked #aio-slate-nav button{white-space:nowrap!important;padding:8px 12px!important}\nhtml #pop-settings#pop-settings.nx-settings-stacked .aio-slate-content>:not(#aio-slate-top):not(#aio-slate-nav),\nhtml #pop-settings#pop-settings.nx-settings-stacked.aio-slate-content>:not(#aio-slate-top):not(#aio-slate-nav){grid-area:3/1/4/2;padding:12px!important}\n@media (hover:hover){html #pop-settings#pop-settings :is(.aio-bind,.aio-skin-tab,.aio-skin-card,#aio-slate-nav button):not(:disabled):hover{border-color:#83c9e6!important;background:#304b5e!important}}\n";
    // Responsive settings shell. Keep every native/custom control and handler;
    // isolate sizing from the game's scaled UI without changing the canvas.
    let nxSettingsRAF=0,nxSettingsObserved=null,nxSettingsObserver=null,nxSettingsListening=false;
    function nxSettingsDimensions(w,h,touch){
        const compact=touch||w<780||h<500;
        const margin=compact?8:24;
        const width=Math.max(1,Math.min(w-2*margin,compact?1280:1060));
        const height=Math.max(1,Math.min(h-2*margin,compact?900:780));
        return {width:Math.floor(width),height:Math.floor(height),compact,stacked:width<600||height>width*1.1};
    }
    function nxSettingsCompensation(rendered,logical,current){
        const external=rendered/logical/current;
        if(!Number.isFinite(external)||external<=0)return 1;
        return Math.max(.4,Math.min(3,Math.round(1000/external)/1000));
    }
    function nxSettingsFit(){
        nxSettingsRAF=0;
        const panel=get('pop-settings');if(!panel?.classList.contains('aio-slate-panel')||!visible(panel)||!visible(get('pop-ui')))return;
        const vv=window.visualViewport,w=vv?.width||innerWidth,h=vv?.height||innerHeight;
        const dims=nxSettingsDimensions(w,h,nxMobileIsTouch());
        panel.classList.toggle('nx-settings-compact',dims.compact);
        panel.classList.toggle('nx-settings-stacked',dims.stacked);
        const put=(key,value)=>{if(panel.style.getPropertyValue(key)!==value)panel.style.setProperty(key,value);};
        put('--nx-settings-width',dims.width+'px');put('--nx-settings-height',dims.height+'px');
        const prior=Number(panel.style.getPropertyValue('--nx-settings-zoom'))||1;
        const measured=panel.getBoundingClientRect().width,logical=panel.offsetWidth;
        if(measured>0&&logical>0){
            const compensation=nxSettingsCompensation(measured,logical,prior);
            if(Math.abs(compensation-prior)>.015)put('--nx-settings-zoom',String(compensation));
        }
    }
    function nxSettingsSchedule(){if(!nxSettingsRAF)nxSettingsRAF=requestAnimationFrame(nxSettingsFit);}
    function nxSettingsDesign(panel){
        if(!get('nx-settings-design')){
            const style=document.createElement('style');style.id='nx-settings-design';style.textContent=NX_SETTINGS_DESIGN;
            (document.head||document.documentElement).append(style);
        }
        if(nxSettingsObserved!==panel){
            nxSettingsObserver?.disconnect();nxSettingsObserved=panel;
            if(typeof ResizeObserver==='function'){nxSettingsObserver=new ResizeObserver(nxSettingsSchedule);nxSettingsObserver.observe(panel);}
        }
        if(!nxSettingsListening){
            nxSettingsListening=true;window.addEventListener('resize',nxSettingsSchedule);
            window.visualViewport?.addEventListener('resize',nxSettingsSchedule);
        }
        nxSettingsSchedule();
    }

    // SKID / lmao 99.9: original visual implementation, integrated locally. No external script,
    // extra WebSocket, automation, texture swaps or remote executable code.
    const nxSkidModules=new Map();
    const nxSkidDefaults={hud:false,perfHud:false,shadows:false,blur:false,arrows:false,arrowSize:11,arrowEnemy:'#cc5151',arrowAlly:'#8ecc51',itemCounter:false,counterNormal:'#ffffff',counterFull:'#ff6b6b',markers:false,markerSize:5,markerMine:'#35d06a',markerAlly:'#3aa0ff',markerEnemy:'#ff3b3b',spinSpikes:false,spinSpeed:3.1,bubbles:false,bubbleSize:1,bubbleSpeed:1,bubblePalette:'client',bubbleColor:'#fff5eb',nightMode:false,nightDarkness:40,snow:false,snowColor:'#ffffff',rainDrizzle:false,rainRain:false,rainDownpour:false,rainStorm:false,rainFoggy:false,rainSound:false,rainVolume:40};
    const nxSkidRain=[['rainDrizzle','Drizzle',50,5,3],['rainRain','Rain',150,15,7],['rainDownpour','Downpour',300,15,7],['rainStorm','Storm',400,25,15],['rainFoggy','Foggy Rain',150,15,7]];
    const nxSkidGroups=[
        ['HUD & UI',[['hud','Ping / FPS'],['perfHud','Performance HUD'],['shadows','Player Shadows'],['blur','Edge Blur']]],
        ['Overlays',[['arrows','Arrows'],['arrowSize','Arrow size',4,40,1],['arrowEnemy','Enemy color'],['arrowAlly','Ally color'],['itemCounter','Item Counter'],['counterNormal','Counter color'],['counterFull','Full counter color'],['markers','Spike Markers'],['markerSize','Marker size',4,40,1],['markerMine','My structures'],['markerAlly','Ally structures'],['markerEnemy','Enemy structures'],['spinSpikes','Spinning Spikes'],['spinSpeed','Spin speed',0,30,.1]]],
        ['Bubbles',[['bubbles','Bubbles'],['bubbleSize','Bubble size',.4,2.5,.05],['bubbleSpeed','Bubble speed',0,3,.05],['bubblePalette','Palette',['client','newyear','rainbow','caramel']],['bubbleColor','Custom color']]],
        ['Ambience',[['nightMode','Night Mode'],['nightDarkness','Darkness',0,90,1],['snow','Snow'],['snowColor','Snow color'],...nxSkidRain.map(r=>[r[0],r[1]]),['rainSound','Rain Sound / Thunder'],['rainVolume','Volume',0,100,1]]]
    ];
    function nxSkidNormalize(raw){
        const out={...nxSkidDefaults};
        for(const [,rows] of nxSkidGroups)for(const [key,,min,max] of rows){
            const v=raw?.[key],d=out[key];
            if(typeof d==='boolean'){if(typeof v==='boolean')out[key]=v;}
            else if(typeof d==='number'){if(typeof v==='number'&&Number.isFinite(v))out[key]=Math.max(min,Math.min(max,v));}
            else if(Array.isArray(min)){if(min.includes(v))out[key]=v;}
            else if(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v))out[key]=v;
        }
        return out;
    }
    cfg.skid=cfg.skid&&typeof cfg.skid==='object'&&!Array.isArray(cfg.skid)?cfg.skid:{};
    cfg.skid.lmao=nxSkidNormalize(cfg.skid.lmao);

    // Original lmao 99.9 Visuals. Only configuration, packet feed and
    // startup are bridged; no original automation or extra network hooks.
    const nxSkidLmao=cfg.skid.lmao;
    const nxSkidEngine=(()=>{
        const config=Object.create(nxSkidLmao);
        Object.defineProperties(config,{
            markerColors:{get:()=>({mine:nxSkidLmao.markerMine,ally:nxSkidLmao.markerAlly,enemy:nxSkidLmao.markerEnemy})},
            arrowColors:{get:()=>({enemy:nxSkidLmao.arrowEnemy,teammate:nxSkidLmao.arrowAlly})},
            counterColors:{get:()=>({normal:nxSkidLmao.counterNormal,full:nxSkidLmao.counterFull})},
            enemyDetect:{value:false}
        });
        const defaultConfig=nxSkidDefaults;
        const player={get id(){return alive?myId:null;},get isAlive(){return alive;},x:0,y:0,sid:null,clan:0,ping:0};
    const clampSize = (v) => {
        v = parseInt(v, 10);
        if (isNaN(v)) v = 5;
        return Math.min(40, Math.max(2, v));
    };

    const clampNight = (v) => {
        v = parseInt(v, 10);
        if (isNaN(v)) v = defaultConfig.nightDarkness;
        return Math.min(90, Math.max(0, v));
    };
    const clampSpin = (v) => {
        v = parseFloat(v);
        if (isNaN(v)) v = defaultConfig.spinSpeed;
        return Math.min(30, Math.max(0, Math.round(v * 10) / 10));
    };
    const clampBubSize = (v) => {
        v = parseFloat(v);
        if (isNaN(v)) v = 1;
        return Math.min(2.5, Math.max(0.4, Math.round(v * 100) / 100));
    };
    const clampBubSpeed = (v) => {
        v = parseFloat(v);
        if (isNaN(v)) v = 1;
        return Math.min(3, Math.max(0, Math.round(v * 100) / 100));
    };

    const clampVol = (v) => {
        v = parseInt(v, 10);
        if (isNaN(v)) v = defaultConfig.rainVolume;
        return Math.min(100, Math.max(0, v));
    };

    const SPIKE_TYPES = new Set([2, 7, 17]);
    const TRAP_TYPES = new Set([6]);
    const TRACKED_TYPES = new Set([2, 6, 7, 8, 10, 13, 16, 17]);
    const ITEM_GROUPS = [
        { name: 'Wall', types: new Set([8]), max: 100 },
        { name: 'Spike', types: new Set([2, 7, 17]), max: 30 },
        { name: 'Windmill', types: new Set([13, 16]), max: 8 },
        { name: 'Trap', types: new Set([6, 10]), max: 12 }
    ];

    const SLOT_ICONS = [
        [/inv_wood_wall/, 'Wall'],
        [/inv_[a-z_]*spike/, 'Spike'],
        [/inv_[a-z_]*mill/, 'Windmill'],
        [/inv_(trap|boost)/, 'Trap']
    ];

    class Markers {
        constructor(player, config) {
            this.player = player; this.config = config;
            this.objects = new Map();
            this.players = new Map();
            this.all = new Map();
            this.stats = new Map();
            this.debug = false;
            this.tracks = new Map();
            this.trapIds = new Set();
            this.learned = new WeakMap();
            this.slotCache = new WeakMap();
            this._counts = null; this._countsAt = 0;

            this.kindCache = new Map();

        }
        clear() {
            this.objects.clear(); this.players.clear(); this.all.clear(); this.trapIds.clear(); this.tracks.clear();
            this.kindCache.clear();
        }
        track(type, owner, id, x, y, flags, clan, health) {
            if (type === 0) {
                this.players.set(owner, clan);
                if ((flags & 2) || health <= 0) this.tracks.delete(id);
                else {
                    const now = performance.now();
                    let tr = this.tracks.get(id);
                    if (!tr) {
                        tr = { x, y, clan, t: now, sx: x, sy: y, px: x, py: y, t0: now, dur: 50 };
                        this.tracks.set(id, tr);
                    } else {
                        tr.clan = clan;
                        const jump = (x - tr.sx) * (x - tr.sx) + (y - tr.sy) * (y - tr.sy);
                        if (jump > 400 * 400) {
                            tr.x = tr.px = tr.sx = x;
                            tr.y = tr.py = tr.sy = y;
                            tr.t0 = now;
                            tr.dur = 50;
                        } else if (tr.x !== x || tr.y !== y) {
                            tr.px = tr.sx;
                            tr.py = tr.sy;
                            tr.x = x;
                            tr.y = y;
                            tr.dur = Math.min(220, Math.max(45, now - tr.t));
                            tr.t0 = now;
                        }
                        tr.t = now;
                    }
                }
                return;
            }
            if (flags & 2) this.all.delete(id); else this.all.set(id, { type, x, y });
            if (!TRACKED_TYPES.has(type)) return;
            if (flags & 2) { this.objects.delete(id); this.trapIds.delete(id); return; }
            this.objects.set(id, { id, type, x, y, owner, clan, health });
            if (TRAP_TYPES.has(type)) this.trapIds.add(id);
        }
        kind(o) {
            const now = performance.now();

            if (o.owner === this.player.sid) return 'mine';

            if (this.player.id && o.owner === this.player.id) return 'mine';

            const myClan = this.player.clan;
            const ownerClan = this.players.has(o.owner) ? this.players.get(o.owner) : o.clan;
            let realKind = myClan && ownerClan === myClan ? 'ally' : 'enemy';


            let cached = this.kindCache.get(o.id);
            if (cached && cached.kind !== realKind && now - cached.time < 300) {
                return cached.kind;
            }
            this.kindCache.set(o.id, { kind: realKind, time: now });
            return realKind;
        }
        spriteCenter(ctx, img, args) {
            let x, y, w, h;
            if (args.length === 2) { x = args[0]; y = args[1]; w = img.width; h = img.height; }
            else if (args.length === 4) { x = args[0]; y = args[1]; w = args[2]; h = args[3]; }
            else if (args.length === 8) { x = args[4]; y = args[5]; w = args[6]; h = args[7]; }
            else return null;

            const m = ctx.getTransform();
            const lx = x + w / 2, ly = y + h / 2;
            const px = m.a * lx + m.c * ly + m.e;
            const py = m.b * lx + m.d * ly + m.f;

            const canvas = ctx.canvas;
            const scale = Math.max(canvas.height / 1026, canvas.width / 1824);
            return {
                px, py, scale,
                pw: w * Math.hypot(m.a, m.b), ph: h * Math.hypot(m.c, m.d),
                wx: this.player.x + (px - canvas.width / 2) / scale,
                wy: this.player.y + (py - canvas.height / 2) / scale
            };
        }
        getCounts() {
            const now = performance.now();
            if (this._counts && now - this._countsAt < 150) return this._counts;
            const counts = {};
            for (const g of ITEM_GROUPS) counts[g.name] = 0;
            for (const o of this.objects.values()) {
                if (o.owner !== this.player.sid) continue;
                for (const g of ITEM_GROUPS) if (g.types.has(o.type)) counts[g.name]++;
            }
            this._counts = counts; this._countsAt = now;
            return counts;
        }
        drawSlotCount(ctx, img, args) {
            if (!(img instanceof HTMLImageElement)) return;
            let name = this.slotCache.get(img);
            if (name === undefined) {
                const src = (img.src || '').toLowerCase().split('?')[0].split('/').pop();
                const hit = SLOT_ICONS.find(([re]) => re.test(src));
                name = hit ? hit[1] : null;
                this.slotCache.set(img, name);
            }
            if (!name || this.player.id === null || !this.player.isAlive) return;
            const group = ITEM_GROUPS.find(g => g.name === name);
            const c = this.spriteCenter(ctx, img, args);
            if (!group || !c) return;
            const count = this.getCounts()[name];
            const s = c.scale;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = 1;
            ctx.font = `bold ${Math.max(9, Math.round(19 * s))}px Montserrat, sans-serif`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 3.5 * s;
            ctx.strokeStyle = '#141414';
            const text = count + '/' + group.max;
            const x = c.px + c.pw / 2 - 4 * s, y = c.py - c.ph / 2 + 3 * s;
            ctx.strokeText(text, x, y);
            ctx.fillStyle = count >= group.max ? this.config.counterColors.full : this.config.counterColors.normal;
            ctx.fillText(text, x, y);
            ctx.restore();
        }
        debugSprite(ctx, img, args) {
            if (this.player.id === null) return;
            const c = this.spriteCenter(ctx, img, args);
            if (!c) return;
            let best = null, bestDist = 40 * 40;
            for (const o of this.all.values()) {
                const dx = o.x - c.wx, dy = o.y - c.wy;
                const d = dx * dx + dy * dy;
                if (d < bestDist) { bestDist = d; best = o; }
            }
            if (!best) return;
            const key = (img.src || '?') + '|' + best.type;
            this.stats.set(key, (this.stats.get(key) || 0) + 1);
        }
        nearest(types, c, maxDist = 90) {
            let best = null, bestDist = maxDist * maxDist;
            for (const o of this.objects.values()) {
                if (!types.has(o.type)) continue;
                const dx = o.x - c.wx, dy = o.y - c.wy;
                const d = dx * dx + dy * dy;
                if (d < bestDist) { bestDist = d; best = o; }
            }
            return best;
        }
        drawDot(ctx, c, obj) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.arc(c.px, c.py, this.config.markerSize * c.scale, 0, Math.PI * 2);
            ctx.fillStyle = this.config.markerColors[this.kind(obj)];
            ctx.fill();
            ctx.lineWidth = 2 * c.scale;
            ctx.strokeStyle = '#141414';
            ctx.stroke();
            ctx.restore();
        }
        mark(ctx, sprite, img, args) {
            if (this.player.id === null || !this.player.isAlive) return;
            const c = this.spriteCenter(ctx, img, args);
            if (!c) return;
            const best = this.nearest(sprite === 'trap' ? TRAP_TYPES : SPIKE_TYPES, c);
            if (best) this.drawDot(ctx, c, best);
        }
        markLearned(ctx, img, args) {
            if (this.trapIds.size === 0 || this.player.id === null || !this.player.isAlive) return;
            if (typeof img !== 'object' || img === null) return;
            let st = this.learned.get(img);
            if (!st) { st = { hits: 0, total: 0, ids: new Set(), trap: false, done: false }; this.learned.set(img, st); }
            if (st.done) return;
            const c = this.spriteCenter(ctx, img, args);
            if (!c) return;

            const near = this.nearest(TRAP_TYPES, c);
            if (!st.trap) {
                if (this.nearPlayer(c)) return;
                st.total++;
                if (near) { st.hits++; st.ids.add(near.id); }
                if (st.total >= 40) {
                    const ratio = st.hits / st.total;
                    if (ratio >= 0.75 && st.ids.size >= 2) st.trap = true;
                    else if (st.total >= 400 && ratio < 0.2) st.done = true;
                }
                if (!st.trap) return;
            }
            if (near) this.drawDot(ctx, c, near);
        }
        nearPlayer(c) {
            const R2 = 90 * 90;
            let dx = c.wx - this.player.x, dy = c.wy - this.player.y;
            if (dx * dx + dy * dy < R2) return true;
            const now = performance.now();
            for (const [id, t] of this.tracks) {
                if (id === this.player.id || now - t.t > 400) continue;
                dx = c.wx - t.x; dy = c.wy - t.y;
                if (dx * dx + dy * dy < R2) return true;
            }
            return false;
        }
    }

    class Visuals {
        constructor(player, config, markers) {
            this.player = player; this.config = config; this.markers = markers;
            this.dpr = 1;
            this.canvas = document.createElement('canvas');
            this.canvas.id = 'macro-visuals';
            this.canvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:9;';
            this.ctx = this.canvas.getContext('2d');
            this.frames = 0; this.fpsT = performance.now(); this.fps = 0;
            window.addEventListener('resize', () => this.resize());
            this.resize();
            requestAnimationFrame(() => this.frame());
        }
        resize() {
            this.dpr = window.devicePixelRatio || 1;
            this.canvas.width = Math.round(window.innerWidth * this.dpr);
            this.canvas.height = Math.round(window.innerHeight * this.dpr);
        }
        frame() {
            requestAnimationFrame(() => this.frame());
            if (!document.body) return;
            if (!this.canvas.isConnected) {
                document.body.appendChild(this.canvas);
            }
            const ctx = this.ctx, w = window.innerWidth, h = window.innerHeight;
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            this.frames++;
            const tn = performance.now();
            if (tn - this.fpsT >= 1000) { this.fps = Math.round(this.frames * 1000 / (tn - this.fpsT)); this.frames = 0; this.fpsT = tn; }
            const inGame = this.player.id !== null && this.player.isAlive;
            if (!inGame) return;

            if (this.config.shadows) this.drawShadows(ctx, w, h);
            if (this.config.hud) this.drawHud(ctx);
            if (this.config.arrows) this.drawTracers(ctx, w, h);
            if (this.config.enemyDetect) this.drawEnemy(ctx, w, h);
        }
        drawShadows(ctx, w, h) {
            const scale = Math.max(h / 1026, w / 1824);
            const cx = w / 2, cy = h / 2;
            const now = performance.now();
            const me = this.markers.tracks.get(this.player.id);
            let mx = this.player.x, my = this.player.y;
            if (me) { this.glide(me, now); mx = me.sx; my = me.sy; }

            ctx.save();
            ctx.filter = 'blur(4px)';
            for (const [id, t] of this.markers.tracks) {
                if (now - t.t > 700) continue;
                this.glide(t, now);
                const dx = t.sx - mx, dy = t.sy - my;
                const px = cx + dx * scale;
                const py = cy + dy * scale;
                ctx.beginPath();
                ctx.ellipse(px, py + 12 * scale, 16 * scale, 6 * scale, 0, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fill();
            }
            ctx.restore();
        }
        drawHud(ctx) {
            const ping = this.player.ping || 0;
            ctx.save();
            ctx.font = 'bold 14px Montserrat, sans-serif';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#141414';
            const t1 = ping + ' ms', t2 = this.fps + ' FPS';
            ctx.strokeText(t1, 14, 14);
            ctx.fillStyle = ping < 60 ? '#6dff8c' : ping < 120 ? '#ffd45e' : '#ff6b6b';
            ctx.fillText(t1, 14, 14);
            ctx.strokeText(t2, 14, 33);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(t2, 14, 33);
            ctx.restore();
        }
        glide(t, now) {
            const u = Math.min(1, (now - t.t0) / (t.dur || 50));
            const s = u * u * (3 - 2 * u);
            t.sx = t.px + (t.x - t.px) * s;
            t.sy = t.py + (t.y - t.py) * s;
        }
        drawEnemy(ctx, w, h) {
            const now = performance.now(), myClan = this.player.clan;
            let best = null, bd = Infinity;
            for (const [id, t] of this.markers.tracks) {
                if (id === this.player.id || now - t.t > 700) continue;
                if (myClan && t.clan === myClan) continue;
                const dx = t.x - this.player.x, dy = t.y - this.player.y;
                const d = dx * dx + dy * dy;
                if (d < bd) { bd = d; best = t; }
            }
            if (!best) return;
            const text = `Enemy ${Math.round(Math.sqrt(bd))} | ${Math.round(best.health ?? 100)}% HP`;
            ctx.save();
            ctx.font = 'bold 16px Montserrat, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#141414';
            ctx.strokeText(text, w / 2, 70);
            ctx.fillStyle = this.config.arrowColors.enemy;
            ctx.fillText(text, w / 2, 70);
            ctx.restore();
        }
        drawTracers(ctx, w, h) {
            const scale = Math.max(h / 1026, w / 1824);
            const cx = w / 2, cy = h / 2;
            const myClan = this.player.clan;
            const now = performance.now();
            const me = this.markers.tracks.get(this.player.id);
            let mx = this.player.x, my = this.player.y;
            if (me) { this.glide(me, now); mx = me.sx; my = me.sy; }
            ctx.lineCap = 'round';
            for (const [id, t] of this.markers.tracks) {
                if (now - t.t > 5000) { this.markers.tracks.delete(id); continue; }
                if (id === this.player.id || now - t.t > 700) continue;
                this.glide(t, now);
                const dx = t.sx - mx, dy = t.sy - my;
                const dist = Math.hypot(dx, dy);
                if (dist < 1) continue;
                const angle = Math.atan2(dy, dx);
                const color = myClan && t.clan === myClan ? this.config.arrowColors.teammate : this.config.arrowColors.enemy;
                ctx.strokeStyle = color;
                const d = Math.min(116, dist - 16);
                if (d <= 0) continue;
                const ax = cx + Math.cos(angle) * d * scale;
                const ay = cy + Math.sin(angle) * d * scale;
                const size = this.config.arrowSize;
                const len = size * scale;
                ctx.globalAlpha = 0.6;
                ctx.lineWidth = size * 0.45 * scale;
                ctx.beginPath();
                ctx.moveTo(ax + Math.cos(angle + 2.5) * len, ay + Math.sin(angle + 2.5) * len);
                ctx.lineTo(ax, ay);
                ctx.lineTo(ax + Math.cos(angle - 2.5) * len, ay + Math.sin(angle - 2.5) * len);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
    }

    class RainSystem {
        constructor(config) {
            this.config = config;
            this.canvas = document.createElement('canvas');
            this.canvas.id = 'rain-canvas';
            this.canvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:99999998;';
            this.ctx = this.canvas.getContext('2d');
            this.drops = [];
            this.resize();
            window.addEventListener('resize', () => this.resize());
            document.body.appendChild(this.canvas);
            requestAnimationFrame(() => this.update());
        }
        resize() {
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.initDrops();
        }
        initDrops() {
            this.drops = [];
            const modes = {
                Drizzle: this.config.rainDrizzle,
                Rain: this.config.rainRain,
                Downpour: this.config.rainDownpour,
                Storm: this.config.rainStorm,
                Foggy: this.config.rainFoggy
            };
            for (const [mode, active] of Object.entries(modes)) {
                if (!active) continue;
                let count = 0;
                if (mode === 'Drizzle') count = 50;
                else if (mode === 'Rain') count = 150;
                else if (mode === 'Downpour') count = 300;
                else if (mode === 'Storm') count = 400;
                else if (mode === 'Foggy') count = 150;

                for (let i = 0; i < count; i++) {
                    this.drops.push(this.createDrop(mode, true));
                }
            }
        }
        createDrop(mode, initial = false) {
            const w = this.canvas.width, h = this.canvas.height;
            const speedY = mode === 'Drizzle' ? 5 : (mode === 'Storm' ? 25 : 15);
            const speedX = mode === 'Storm' ? 15 : (mode === 'Drizzle' ? 3 : 7);
            const lean = h * speedX / speedY;
            return {
                x: Math.random() * (w + lean) - lean,
                y: initial ? Math.random() * h : -20 - Math.random() * h * 0.3,
                len: mode === 'Drizzle' ? Math.random() * 10 + 5 : Math.random() * 20 + 10,
                speedY, speedX, lean,
                opacity: mode === 'Foggy' ? 0.3 : 0.6,
                type: mode
            };
        }
        update() {
            requestAnimationFrame(() => this.update());
            const modes = {
                Drizzle: this.config.rainDrizzle,
                Rain: this.config.rainRain,
                Downpour: this.config.rainDownpour,
                Storm: this.config.rainStorm,
                Foggy: this.config.rainFoggy
            };
            let hasActive = Object.values(modes).some(v => v);
            this.canvas.style.display = hasActive ? 'block' : 'none';
            if (!hasActive) return;

            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            for (let i = 0; i < this.drops.length; i++) {
                let d = this.drops[i];
                d.x += d.speedX;
                d.y += d.speedY;
                if (d.y > this.canvas.height || d.x > this.canvas.width) {
                    d.y = -20;
                    d.x = Math.random() * (this.canvas.width + d.lean) - d.lean;
                }

                this.ctx.strokeStyle = d.type === 'Foggy' ? 'rgba(200, 200, 200, 0.5)' : 'rgba(180, 200, 255, 0.6)';
                this.ctx.lineWidth = d.type === 'Drizzle' ? 1 : (d.type === 'Storm' ? 2 : 1.5);
                this.ctx.beginPath();
                this.ctx.moveTo(d.x, d.y);
                this.ctx.lineTo(d.x - d.speedX, d.y - d.len);
                this.ctx.stroke();
            }
            if (modes.Foggy) {
                this.ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
                this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
            }
        }
    }

    const RAIN_SOUNDS = {
        Drizzle: { g: 0.10, lp: 4500 },
        Rain: { g: 0.22, lp: 5500 },
        Downpour: { g: 0.38, lp: 7000 },
        Storm: { g: 0.50, lp: 8000 },
        Foggy: { g: 0.20, lp: 1800 }
    };

    class RainSound {
        constructor(config) {
            this.config = config;
            this.ctx = null; this.noise = null; this.gain = null; this.lp = null;
            this.nextThunder = 0;
            const arm = () => {
                if (!this.config.rainSound || !['rainDrizzle','rainRain','rainDownpour','rainStorm','rainFoggy'].some(k=>this.config[k])) return;
                try { this.ensure(); } catch { return; }
                if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            };
            ['pointerdown', 'mousedown', 'keydown'].forEach(ev => window.addEventListener(ev, arm, true));
            setInterval(() => this.tick(), 150);
        }
        ensure() {
            if (this.ctx) return;
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            const ctx = this.ctx = new AC();
            const len = ctx.sampleRate * 2;
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = buf.getChannelData(0);
            let b0 = 0, b1 = 0, b2 = 0;
            for (let i = 0; i < len; i++) {
                const w = Math.random() * 2 - 1;
                b0 = 0.99765 * b0 + w * 0.0990460;
                b1 = 0.96300 * b1 + w * 0.2965164;
                b2 = 0.57000 * b2 + w * 1.0526913;
                d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
            }
            this.noise = buf;
            const src = ctx.createBufferSource();
            src.buffer = buf; src.loop = true;
            const hp = ctx.createBiquadFilter();
            hp.type = 'highpass'; hp.frequency.value = 400;
            this.lp = ctx.createBiquadFilter();
            this.lp.type = 'lowpass'; this.lp.frequency.value = 5000;
            this.gain = ctx.createGain();
            this.gain.gain.value = 0;
            src.connect(hp); hp.connect(this.lp); this.lp.connect(this.gain); this.gain.connect(ctx.destination);
            src.start();
        }
        thunder(vol) {
            const ctx = this.ctx;
            if (!ctx || ctx.state !== 'running') return;
            const src = ctx.createBufferSource();
            src.buffer = this.noise;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass'; lp.frequency.value = 180;
            const g = ctx.createGain();
            const t = ctx.currentTime;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * 3), t + 0.15);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
            src.connect(lp); lp.connect(g); g.connect(ctx.destination);
            src.start(t, Math.random());
            src.stop(t + 3.4);
        }
        tick() {
            const c = this.config;
            let best = null, foggy = false;
            for (const [key, mode] of [['rainDrizzle', 'Drizzle'], ['rainRain', 'Rain'], ['rainDownpour', 'Downpour'], ['rainStorm', 'Storm'], ['rainFoggy', 'Foggy']]) {
                if (!c[key]) continue;
                if (mode === 'Foggy') foggy = true;
                if (!best || RAIN_SOUNDS[mode].g > best.g) best = Object.assign({ mode }, RAIN_SOUNDS[mode]);
            }
            const vol = clampVol(c.rainVolume) / 100;
            const target = c.rainSound && best ? best.g * vol : 0;
            // Browser audio must be armed by a user gesture.
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            this.gain.gain.setTargetAtTime(target, t, 0.25);
            if (best) this.lp.frequency.setTargetAtTime(foggy ? Math.min(best.lp, 2500) : best.lp, t, 0.25);
            if (target > 0 && best.mode === 'Storm') {
                const now = performance.now();
                if (!this.nextThunder) this.nextThunder = now + 3000;
                else if (now > this.nextThunder) {
                    this.thunder(vol * 0.3);
                    this.nextThunder = now + 7000 + Math.random() * 13000;
                }
            } else this.nextThunder = 0;
        }
    }

    const BUBBLE_PALETTES = {
        newyear: ['255, 215, 0', '255, 255, 255', '225, 45, 65', '195, 195, 205', '90, 165, 255'],
        caramel: ['198, 134, 66', '224, 172, 105', '150, 90, 40', '245, 222, 179', '120, 72, 34']
    };

    class BubbleSystem {
        constructor(config) {
            this.config = config;
            this.canvas = document.createElement('canvas');
            this.canvas.id = 'bubble-canvas';
            this.canvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:99999990;display:none;';
            this.ctx = this.canvas.getContext('2d');
            this.w = 0; this.h = 0;
            this.parts = [];
            this.resize();
            for (let i = 0; i < 55; i++) this.parts.push(this.make(false));
            for (let i = 0; i < 16; i++) this.parts.push(this.make(true));
            window.addEventListener('resize', () => this.resize());
            (document.body || document.documentElement).appendChild(this.canvas);
            requestAnimationFrame((t) => this.loop(t));
        }
        resize() {
            this.w = this.canvas.width = window.innerWidth;
            this.h = this.canvas.height = window.innerHeight;
        }
        make(ring) {
            return {
                ring,
                x: Math.random() * this.w, y: Math.random() * this.h,
                r: ring ? 6 + Math.random() * 11 : 1.5 + Math.random() * 2.5,
                vx: (Math.random() - 0.5) * 0.35, vy: -0.15 - Math.random() * 0.35,
                a: ring ? 0.35 + Math.random() * 0.45 : 0.4 + Math.random() * 0.55,
                pulse: Math.random() * Math.PI * 2,
                hue: Math.random() * 360,
                ci: Math.floor(Math.random() * 5)
            };
        }
        color(p, alpha, now) {
            const pal = this.config.bubblePalette;
            if (pal === 'rainbow') return `hsla(${(now * 0.03 + p.hue) % 360}, 100%, 68%, ${alpha})`;
            let rgb;
            if (BUBBLE_PALETTES[pal]) rgb = BUBBLE_PALETTES[pal][p.ci % BUBBLE_PALETTES[pal].length];
            else {
                const h = this.config.bubbleColor;
                rgb = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ');
            }
            return `rgba(${rgb}, ${alpha})`;
        }
        loop(now) {
            requestAnimationFrame((t) => this.loop(t));
            const cfg = this.config;
            if (!cfg.bubbles) { this.canvas.style.display = 'none'; return; }
            this.canvas.style.display = 'block';
            const ctx = this.ctx, w = this.w, h = this.h;
            const size = clampBubSize(cfg.bubbleSize), speed = clampBubSpeed(cfg.bubbleSpeed);
            const margin = 40 * size;
            ctx.clearRect(0, 0, w, h);
            for (const p of this.parts) {
                p.x += p.vx * speed; p.y += p.vy * speed;
                if (p.y < -margin) { p.y = h + margin; p.x = Math.random() * w; }
                else if (p.y > h + margin) { p.y = -margin; p.x = Math.random() * w; }
                if (p.x < -margin) p.x = w + margin;
                if (p.x > w + margin) p.x = -margin;
                const radius = p.r * size;
                const alpha = p.a * (0.8 + 0.2 * Math.sin(now * 0.002 + p.pulse));
                ctx.save();
                if (p.ring) {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
                    ctx.strokeStyle = this.color(p, alpha, now);
                    ctx.lineWidth = Math.max(1.2, 2.4 * Math.sqrt(size));
                    ctx.shadowColor = this.color(p, 0.6, now);
                    ctx.shadowBlur = 8 * Math.sqrt(size);
                    ctx.stroke();
                } else {
                    const gr = radius * 3.5;
                    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, gr);
                    g.addColorStop(0, this.color(p, alpha, now));
                    g.addColorStop(0.4, this.color(p, alpha * 0.45, now));
                    g.addColorStop(1, this.color(p, 0, now));
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, gr, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        }
    }

    class PerfHud {
        constructor(player, config) {
            this.player = player; this.config = config;
            this.frames = 0; this.last = performance.now();
            const el = document.createElement('div');
            el.id = 'perf-hud';
            el.style.cssText = 'position:fixed;top:8px;right:12px;z-index:10000;pointer-events:none;display:none;gap:10px;padding:4px 10px;background:rgba(15,17,20,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:4px;font:600 11px Montserrat,monospace,sans-serif;letter-spacing:0.5px;color:#e2e8f0;text-shadow:0 1px 2px rgba(0,0,0,0.85);user-select:none;';
            el.innerHTML = '<span><span style="color:#94a3b8">FPS </span><b id="perf-fps">--</b></span><span style="opacity:.3">|</span><span><span style="color:#94a3b8">MEM </span><b id="perf-mem">--</b></span><span style="opacity:.3">|</span><span><span style="color:#94a3b8">PING </span><b id="perf-ping">--</b></span>';
            this.el = el;
            (document.body || document.documentElement).appendChild(el);
            this.fpsEl = el.querySelector('#perf-fps');
            this.memEl = el.querySelector('#perf-mem');
            this.pingEl = el.querySelector('#perf-ping');
            requestAnimationFrame((t) => this.loop(t));
        }
        loop(now) {
            requestAnimationFrame((t) => this.loop(t));
            this.frames++;
            if (now - this.last < 500) return;
            const show = !!this.config.perfHud;
            this.el.style.display = show ? 'flex' : 'none';
            if (show) {
                this.fpsEl.textContent = Math.round(this.frames * 1000 / (now - this.last));
                const m = performance.memory;
                this.memEl.textContent = m ? Math.round(m.usedJSHeapSize / 1048576) + ' MB' : 'N/A';
                const ping = this.player.ping;
                this.pingEl.textContent = ping > 0 ? ping + ' ms' : 'N/A';
                this.pingEl.style.color = ping < 60 ? '#6dff8c' : ping < 120 ? '#ffd45e' : '#ff6b6b';
            }
            this.frames = 0; this.last = now;
        }
    }
        const engineMarkers=new Markers(player,config);
        function reset(){engineMarkers.clear();engineMarkers._counts=null;engineMarkers._countsAt=0;player.x=0;player.y=0;player.sid=null;player.clan=0;player.ping=0;}
        function track(p){
            if(p[0]!==20||(p.length-1)%19||!alive)return;
            for(let i=1;i+18<p.length;i+=19){
                const type=p[i],owner=p[i+1],id=p[i+2]|p[i+3]<<8,x=p[i+4]|p[i+5]<<8,y=p[i+6]|p[i+7]<<8,flags=p[i+8],clan=p[i+12],health=p[i+13]/255*100;
                engineMarkers.track(type,owner,id,x,y,flags,clan,health);
                if(type===0&&id===myId){player.x=x;player.y=y;player.clan=clan;player.sid=owner;}
            }
        }
        function ping(p){if(p[0]===15&&Number.isFinite(p[1])&&p[1]>=0&&p[1]<=60000)player.ping=p[1];}
        let started=false,drawInstalled=false,rain=null,bubble=null,visuals=null,perf=null,sound=null,night=null,blur=null,updateSnowConfig=null;
        let lastRain='';
        function installDraw(){
            if(drawInstalled||!window.CanvasRenderingContext2D?.prototype)return;
            drawInstalled=true;
    const original_draw_image = CanvasRenderingContext2D.prototype.drawImage;
    const spriteKinds = new WeakMap();
    const spinSpikeNames = new Set(['spike.png', 'hard_spike.png', 'big_spike.png', 'ice_spike.png']);

    function isSpinSpike(img) {
        if (!(img instanceof HTMLImageElement) || !img.src) return false;
        const file = img.src.toLowerCase().split('?')[0].split('/').pop();
        return spinSpikeNames.has(file);
    }

    function spikeDest(img, args) {
        if (args.length === 2) return { x: args[0], y: args[1], w: img.width, h: img.height, src: null };
        if (args.length === 4) return { x: args[0], y: args[1], w: args[2], h: args[3], src: null };
        if (args.length === 8) return { x: args[4], y: args[5], w: args[6], h: args[7], src: args.slice(0, 4) };
        return null;
    }

    function drawSpinningSpike(ctx, img, args) {
        const dest = spikeDest(img, args);
        if (!dest || !dest.w || !dest.h) return false;
        const speed = clampSpin(config.spinSpeed);
        const rotation = (performance.now() / 1000 * speed) % (Math.PI * 2);
        ctx.save();
        ctx.translate(dest.x + dest.w / 2, dest.y + dest.h / 2);
        ctx.rotate(rotation);
        if (dest.src) original_draw_image.call(ctx, img, dest.src[0], dest.src[1], dest.src[2], dest.src[3], -dest.w / 2, -dest.h / 2, dest.w, dest.h);
        else original_draw_image.call(ctx, img, -dest.w / 2, -dest.h / 2, dest.w, dest.h);
        ctx.restore();
        return true;
    }

    function spriteKind(img) {
        if (!(img instanceof HTMLImageElement)) return null;
        let kind = spriteKinds.get(img);
        if (kind === undefined) {
            const src = (img.src || '').toLowerCase();
            kind = src.includes('trap') ? 'trap' : (src.includes('spike') ? 'spike' : null);
            spriteKinds.set(img, kind);
        }
        return kind;
    }

    CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
        const cfg = config;
        const spin = cfg && cfg.spinSpikes && this.canvas && this.canvas.id === 'game-canvas' && isSpinSpike(img);
        let result;
        if (spin && drawSpinningSpike(this, img, args)) result = undefined;
        else result = original_draw_image.apply(this, arguments);
        try {
            const markers = engineMarkers;
            if (markers && this.canvas && this.canvas.id === 'game-canvas') {
                if (markers.debug && img instanceof HTMLImageElement) markers.debugSprite(this, img, args);
                if (markers.config.itemCounter) markers.drawSlotCount(this, img, args);
                if (markers.config.markers) {
                    const sprite = spriteKind(img);
                    if (sprite) markers.mark(this, sprite, img, args);
                    else markers.markLearned(this, img, args);
                }
            }
        } catch (err) {}
        return result;
    };
        }
        function wake(key){
            if(!started)return;
            const a=clampNight(config.nightDarkness)/100,edge=Math.min(a+.3,.92);
            night.style.background='radial-gradient(rgba(0, 0, 0, '+a+') 40%, rgba(0, 0, 0, '+edge+') 100%)';
            night.style.display=config.nightMode?'block':'none';
            blur.style.display=config.blur?'block':'none';
            updateSnowConfig();
            const sig=['rainDrizzle','rainRain','rainDownpour','rainStorm','rainFoggy'].map(k=>config[k]).join('/');
            if(lastRain!==sig||['nightMode','nightDarkness','snow','snowColor','blur'].includes(key)){lastRain=sig;rain.initDrops();}
            rain.canvas.style.display=nxSkidRain.some(([k])=>config[k])?'block':'none';
            bubble.canvas.style.display=config.bubbles?'block':'none';
            if(!config.perfHud)perf.el.style.display='none';
        }
        function start(){
            if(started||!document.body)return;
            started=true;
            night=document.createElement('div');night.className='night-card';night.id='nx-skid-night';
            night.style.cssText='position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 8;';
            blur=document.createElement('div');blur.id='nx-skid-edge-blur';
            blur.style.cssText='position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 7; display: none; backdrop-filter: blur(8px); mask-image: radial-gradient(ellipse at center, transparent 40%, black 100%); -webkit-mask-image: radial-gradient(ellipse at center, transparent 40%, black 100%);';
            document.body.append(night,blur);
            visuals=new Visuals(player,config,engineMarkers);
            rain=new RainSystem(config);
            bubble=new BubbleSystem(config);
            perf=new PerfHud(player,config);
            sound=new RainSound(config);
            {
    const snowCanvas = document.createElement('canvas');
    snowCanvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:99999999;';
    const snowCtx = snowCanvas.getContext('2d');
    const snowflakes = [];
    const maxSnowflakes = 40;
    let snowRGB = '255, 255, 255';

    function applySnow() {
        const cfg = config;
        const hex = cfg.snowColor;
        snowRGB = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
        snowCanvas.style.display = cfg.snow ? 'block' : 'none';
    }

    function resizeSnow() {
        snowCanvas.width = window.innerWidth;
        snowCanvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resizeSnow);

    function createSnowflake() {
        return {
            x: Math.random() * snowCanvas.width,
            y: Math.random() * snowCanvas.height - snowCanvas.height,
            radius: Math.random() * 4 + 2.5,
            speedY: Math.random() * 1.5 + 0.5,
            speedX: Math.random() * 1 - 0.5,
            opacity: Math.random() * 0.2 + 0.8
        };
    }

    function initSnow() {
        resizeSnow();
        for (let i = 0; i < maxSnowflakes; i++) snowflakes.push(createSnowflake());
        if (!document.body.contains(snowCanvas)) document.body.appendChild(snowCanvas);
        applySnow();
        requestAnimationFrame(updateSnow);
    }

    function updateSnow() {
        requestAnimationFrame(updateSnow);
        if (!config.snow) return;
        snowCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
        for (let i = 0; i < snowflakes.length; i++) {
            const flake = snowflakes[i];
            flake.x += flake.speedX;
            flake.y += flake.speedY;
            if (flake.y > snowCanvas.height) { flake.y = -10; flake.x = Math.random() * snowCanvas.width; }
            if (flake.x > snowCanvas.width) flake.x = 0;
            if (flake.x < 0) flake.x = snowCanvas.width;
            const gradient = snowCtx.createRadialGradient(flake.x, flake.y, 0, flake.x, flake.y, flake.radius);
            gradient.addColorStop(0, `rgba(${snowRGB}, ${flake.opacity})`);
            gradient.addColorStop(0.3, `rgba(${snowRGB}, ${flake.opacity * 0.9})`);
            gradient.addColorStop(1, `rgba(${snowRGB}, 0)`);
            snowCtx.fillStyle = gradient;
            snowCtx.beginPath();
            snowCtx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
            snowCtx.fill();
        }
    }
                updateSnowConfig=applySnow;
                initSnow();
            }
            wake();
        }
        function init(){installDraw();if(document.body)start();else document.addEventListener('DOMContentLoaded',start,{once:true});}
        return {reset,track,ping,wake,init};
    })();
    function nxSkidReset(){nxSkidEngine.reset();}
    function nxSkidTrack(p){nxSkidEngine.track(p);}
    function nxSkidPingPacket(p){nxSkidEngine.ping(p);}
    function nxSkidWake(key){nxSkidEngine.wake(key);}
    function nxSkidInit(){nxSkidEngine.init();}

    function nxSkidLmaoPanel(){
        const wrap=document.createElement('div');wrap.className='aio-appearance-card';wrap.dataset.skidModule='lmao';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='lmao — Visuals';wrap.append(title);
        const note=document.createElement('p');note.style.cssText='font:12px/1.5 system-ui;color:#aab8bf';note.textContent='Original lmao 99.9 visual effects. Counters use observed game objects. Rain audio starts after a user gesture.';wrap.append(note);
        for(const [group,rows] of nxSkidGroups){
            const header=document.createElement('strong');header.textContent=group;header.style.cssText='display:block;margin:12px 0 4px;color:#92b5c7';wrap.append(header);
            for(const [key,label,min,max,step] of rows){
                const row=document.createElement('label');row.className='aio-row';row.style.flexWrap='wrap';row.append(document.createTextNode(label));
                const select=Array.isArray(min),input=document.createElement(select?'select':'input');input.dataset.skidKey=key;
                if(select){input.className='aio-bind';for(const value of min){const o=document.createElement('option');o.value=value;o.textContent=value;input.append(o);}}
                else if(typeof nxSkidDefaults[key]==='boolean')input.type='checkbox';
                else if(typeof nxSkidDefaults[key]==='number'){input.type='number';input.min=min;input.max=max;input.step=step;input.className='aio-bind';input.style.width='76px';}
                else input.type='color';
                if(input.type==='checkbox')input.checked=nxSkidLmao[key];else input.value=nxSkidLmao[key];
                input.addEventListener('change',()=>{const v=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;Object.assign(nxSkidLmao,nxSkidNormalize({...nxSkidLmao,[key]:v}));if(input.type!=='checkbox')input.value=nxSkidLmao[key];save();nxSkidWake(key);if(key==='arrows')renderPlayerArrow();});
                row.append(input);wrap.append(row);
            }
        }
        return wrap;
    }
    nxSkidModules.set('lmao',{panel:nxSkidLmaoPanel});
    function nxSkidPanel(){const el=document.createElement('section');for(const mod of nxSkidModules.values())el.append(mod.panel());collapseGroup(el,'Skid');return el;}



    // Global settings schema: public preferences only, identical client/relay.
    const nxHudBoolKeys=['homeTheme','gameTheme','cleanMenu','topNavigation','showLogo','showExtras','hatShopTransparent','showPlayerArrow','gamepadButtonHud'];
    const nxHudSkidBool=['hud','perfHud','shadows','blur','arrows','itemCounter','markers','spinSpikes','bubbles','nightMode','snow','rainDrizzle','rainRain','rainDownpour','rainStorm','rainFoggy','rainSound'];
    const nxHudSkidColors=['arrowEnemy','arrowAlly','counterNormal','counterFull','markerMine','markerAlly','markerEnemy','bubbleColor','snowColor'];
    const nxHudSkidNumbers={arrowSize:[4,40],markerSize:[2,40],spinSpeed:[0,30],bubbleSize:[.4,2.5],bubbleSpeed:[0,3],nightDarkness:[0,90],rainVolume:[0,100]};

    const nxGlobalBool=['rememberUpgrades','upgradeOnlyClear','showUpgradeHudButton','serverLock','liveServers','preferFrankfurt','autoBuyHats','autoPowerMill','pauseForPlayers','nexusPeerSuggested','nexusBackgroundSuggested'];
    const nxGlobalEnums={hudLanguage:['en','pt','es','de','fr','ru','tr','pl','it','uk'],preferredServerMode:['sandbox','classic','event'],preferredServerRegion:['EU','USA','AS','any'],hatSkinSource:['all','ai','players'],creatorHealMode:['adaptive','frequency'],rankFallbackSide:['auto','left','right'],slateTab:['language','automation','appearance','hats','binds','gamepad','sounds','rank','skid','native:Graphics','native:Texture Packs','native:Keybinds','native:Audio','native:Sound','native:Controls','native:General','native:Gameplay','native:Interface','native:Language','native:other']};
    const nxGlobalKeys=['menuKey','settingsKey','millKey'];
    const nxGlobalPadBool=['enabled','buttonHud','custom','localAimSync','moveY','aimY'];
    const nxGlobalPadActions=['primary','secondary','heal','build','spike','trap','hold1','hold2','mill','attack','settings','menu','shop','auto','up','down','left','right'];
    const nxGlobalSkinId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(v)&&!/^u-[a-f0-9]{32}$/.test(v);
    const nxGlobalNativeId=k=>typeof k==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/.test(k)&&!/(?:password|passwd|secret|token|auth|account|credential|email|login|user.?name|nickname|session|cookie|consent|privacy|payment|personal|private|api.?key|__proto__|constructor|prototype)/i.test(k);
    function nxGlobalNativeValue(v){
        if(typeof v==='boolean')return v;
        if(typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000000)return String(v);
        if(typeof v==='string'&&v.length<=32&&(/^-?\d{1,7}(?:\.\d{1,8})?$/.test(v)&&Math.abs(Number(v))<=1000000||/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(v)||/^(?:en|fr|de|es|pt|pt-BR|ru|tr|pl|nl|it|ar|ja|ko|zh|zh-CN|zh-TW|auto|low|medium|high|off|on|default|english|french|german|spanish|portuguese|russian|turkish)$/i.test(v)))return v;
        return undefined;
    }
    function nxGlobalNativeClean(raw){
        const out={};
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
        for(const k of Object.keys(raw).sort().slice(0,256)){
            if(!nxGlobalNativeId(k))continue;
            const v=nxGlobalNativeValue(raw[k]);if(v!==undefined)out[k]=v;
        }
        return out;
    }
    function nxGlobalNativeKeys(raw){
        const out={};
        if(!raw||typeof raw!=='object')return out;
        for(const k of Object.keys(raw)){
            if(!/^(?:0|[1-9]\d?)$/.test(k)||Number(k)>95)continue;
            const v=raw[k];
            if(typeof v==='string'&&/^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Arrow(?:Up|Down|Left|Right)|(?:Shift|Control|Alt|Meta)(?:Left|Right)|Escape|Space|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|BracketLeft|BracketRight|Backquote|Minus|Equal|Semicolon|Quote|Comma|Period|Slash|Backslash|CapsLock|Numpad[A-Za-z0-9]{1,12})$/.test(v))out[k]=v;
        }
        return out;
    }
    function nxGlobalRankCal(c){
        if(!c||c.v!==2||c.side!=='right'||!Number.isInteger(c.samples)||c.samples>9||![c.w,c.h,c.gap,c.dy].every(Number.isFinite)||c.w<.25||c.w>4||c.h<.25||c.h>4||c.gap<0||c.gap>1.5||Math.abs(c.dy)>.65)return null;
        if(c.source==='preset'){
            if(c.samples!==0||c.w!==1.45||c.h!==1.60||c.gap!==.24||c.dy!==0)return null;
        }else if(c.samples<5)return null;
        return {v:2,side:'right',w:c.w,h:c.h,gap:c.gap,dy:c.dy,samples:c.samples,...(c.source==='preset'?{source:'preset'}:{})};
    }
    function nxGlobalPoint(raw,max){
        if(!raw||![raw.x,raw.y].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max))return null;
        return {x:raw.x,y:raw.y};
    }
    function nxGlobalClean(raw){
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
        const out={};
        for(const k of nxGlobalBool)if(typeof raw[k]==='boolean')out[k]=raw[k];
        for(const [k,values] of Object.entries(nxGlobalEnums))if(values.includes(raw[k]))out[k]=raw[k];
        for(const k of nxGlobalKeys)if(typeof raw[k]==='string'&&/^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Arrow(?:Up|Down|Left|Right)|(?:Shift|Control|Alt|Meta)(?:Left|Right)|Escape|Space|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|BracketLeft|BracketRight|Backquote|Minus|Equal|Semicolon|Quote|Comma|Period|Slash|Backslash|CapsLock|Numpad[A-Za-z0-9]{1,12})$/.test(raw[k]))out[k]=raw[k];
        if(Number.isInteger(raw.upgradeDelayMs)&&raw.upgradeDelayMs>=0&&raw.upgradeDelayMs<=5000)out.upgradeDelayMs=raw.upgradeDelayMs;
        if(Number.isInteger(raw.creatorFoodHoldMs)&&raw.creatorFoodHoldMs>=1&&raw.creatorFoodHoldMs<=200)out.creatorFoodHoldMs=raw.creatorFoodHoldMs;
        if(Number.isInteger(raw.visualRank)&&raw.visualRank>=-1&&raw.visualRank<=20)out.visualRank=raw.visualRank;
        if(typeof raw.musicPlaylist==='string'&&/^[A-Za-z0-9_-]{10,100}$/.test(raw.musicPlaylist))out.musicPlaylist=raw.musicPlaylist;
        if(raw.native!==undefined)out.native=nxGlobalNativeClean(raw.native);
        if(raw.nativeKeybinds!==undefined)out.nativeKeybinds=nxGlobalNativeKeys(raw.nativeKeybinds);
        const rank=nxGlobalRankCal(raw.rankCalibration);if(rank)out.rankCalibration=rank;
        for(const [k,max] of [['nxMobileDockPosition',1],['peerHatPosition',16384]]){const p=nxGlobalPoint(raw[k],max);if(p)out[k]=p;}
        if(nxGlobalSkinId(raw.winterHatSkin))out.winterHatSkin=raw.winterHatSkin;
        if(raw.hatSkins&&typeof raw.hatSkins==='object'&&!Array.isArray(raw.hatSkins)){
            out.hatSkins={};for(let id=1;id<=11;id++)if(nxGlobalSkinId(raw.hatSkins[id]))out.hatSkins[id]=raw.hatSkins[id];
        }
        if(Array.isArray(raw.hatSkinFavorites))out.hatSkinFavorites=[...new Set(raw.hatSkinFavorites.filter(x=>typeof x==='string'&&/^(?:[1-9]|10|11|14):[a-z0-9][a-z0-9-]{0,47}$/.test(x)&&!/:u-[a-f0-9]{32}$/.test(x)))].slice(0,512);
        if(raw.collapsed&&typeof raw.collapsed==='object'&&!Array.isArray(raw.collapsed)){
            out.collapsed={};for(const k of ['Automation','Game HUD','Hat skins','Custom keybinds','Gamepad','Sounds','Rank','Skid','Graphics','Texture Packs','Keybinds','Audio','Sound','Controls','General','Gameplay','Interface','Language'])if(typeof raw.collapsed[k]==='boolean')out.collapsed[k]=raw.collapsed[k];
        }
        if(raw.nxGamepad&&typeof raw.nxGamepad==='object'&&!Array.isArray(raw.nxGamepad)){
            const p=raw.nxGamepad,pad={mappingRevision:2};
            for(const k of nxGlobalPadBool)if(typeof p[k]==='boolean')pad[k]=p[k];
            for(const k of nxGlobalPadActions)if(Number.isInteger(p[k])&&p[k]>=-1&&p[k]<=63)pad[k]=p[k];
            for(const k of ['mx','my','ax','ay'])if(Number.isInteger(p[k])&&p[k]>=0&&p[k]<=15)pad[k]=p[k];
            if(typeof p.dead==='number'&&Number.isFinite(p.dead)&&p.dead>=.1&&p.dead<=.65)pad.dead=p.dead;
            if([-180,-90,0,90,180].includes(p.visualOffset))pad.visualOffset=p.visualOffset;
            if(Number.isInteger(p.slot)&&p.slot>=3&&p.slot<=12)pad.slot=p.slot;
            out.nxGamepad=pad;
        }
        return out;
    }

    function nxHudClean(value){
        if(!value||typeof value!=='object'||Array.isArray(value)||!value.skid||typeof value.skid!=='object'||Array.isArray(value.skid))return null;
        const out={};
        for(const k of nxHudBoolKeys){if(typeof value[k]!=='boolean')return null;out[k]=value[k];}
        const skid={};
        for(const k of nxHudSkidBool){if(typeof value.skid[k]!=='boolean')return null;skid[k]=value.skid[k];}
        for(const k of nxHudSkidColors){if(typeof value.skid[k]!=='string'||!/^#[0-9a-f]{6}$/i.test(value.skid[k]))return null;skid[k]=value.skid[k];}
        for(const [k,[min,max]] of Object.entries(nxHudSkidNumbers)){const n=value.skid[k];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)return null;skid[k]=n;}
        if(!['client','newyear','rainbow','caramel'].includes(value.skid.bubblePalette))return null;
        skid.bubblePalette=value.skid.bubblePalette;
        out.skid=skid;
        if(value.preferences!==undefined){const p=nxGlobalClean(value.preferences);if(!p)return null;out.preferences=p;}
        return out;
    }

    function nxHudSnapshot(publish=false){
        const preferences={...cfg,hudLanguage:nxHudLanguage(),upgradeDelayMs:upgradeDelayMs(),upgradeOnlyClear:cfg.upgradeOnlyClear===true,showUpgradeHudButton:cfg.showUpgradeHudButton!==false,
            nxGamepad:nxPadConfig(),creatorHealMode:creatorHealMode(),creatorFoodHoldMs:creatorFoodHoldMs(),
            nexusPeerSuggested:publish?!!cfg.nexusPeers:!!(cfg.nexusPeerSuggested??cfg.nexusPeers),
            nexusBackgroundSuggested:publish?!!cfg.nexusBackground:!!(cfg.nexusBackgroundSuggested??cfg.nexusBackground)};
        preferences.native=nxGlobalNativeSnapshot(publish);
        preferences.nativeKeybinds=nxGlobalNativeKeys(read('keybinds'));
        preferences.rankCalibration=nxRankCal;
        preferences.rankFallbackSide=['left','right'].includes(cfg.rankFallbackSide)?cfg.rankFallbackSide:'auto';
        preferences.musicPlaylist=nxMusicPlaylistId(cfg.musicPlaylist)||nxDefaultPlaylist;
        preferences.hatSkins={};
        for(let id=1;id<=11;id++){
            const chosen=cfg.hatSkins?.[id];preferences.hatSkins[id]=nxHatCatalog.get(id)?.some(x=>x.id===chosen)?chosen:'original';
        }
        preferences.winterHatSkin=validWinterSkin(cfg.winterHatSkin)?cfg.winterHatSkin:'original';
        const out={skid:{...nxSkidLmao},preferences:nxGlobalClean(preferences)};
        for(const k of nxHudBoolKeys)out[k]=k==='gamepadButtonHud'?!!nxPadConfig().buttonHud:!!cfg[k];
        return nxHudClean(out);
    }
    function nxHudChoose(current,remote,original,baseline,force=false){
        const result={...current,skid:{...current.skid}};
        for(const k of nxHudBoolKeys){
            const saved=k==='gamepadButtonHud'?original.nxGamepad?.buttonHud:original[k];
            if(force||(saved===undefined&&current[k]===baseline[k]))result[k]=remote[k];
        }
        for(const k of Object.keys(remote.skid)){
            if(force||(original.skid?.lmao?.[k]===undefined&&current.skid[k]===baseline.skid[k]))result.skid[k]=remote.skid[k];
        }
        if(remote.preferences){
            const cur=current.preferences||{},before=baseline.preferences||{},selected={...cur};
            const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj||{},k);
            const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
            for(const [k,v] of Object.entries(remote.preferences)){
                if(k==='nexusPeerSuggested'||k==='nexusBackgroundSuggested'){selected[k]=v;continue;}
                if(k==='hudLanguage'){
                    const hasLocalLanguage=nxGlobalEnums.hudLanguage.includes(original.hudLanguage)||nxGlobalEnums.hudLanguage.includes(original.nexusWelcomeLanguage);
                    if(force||(!hasLocalLanguage&&same(cur[k],before[k])))selected[k]=v;
                    continue;
                }
                if(k==='rankCalibration'){
                    if(force||(!original.rankCalibration&&same(cur[k],before[k])))selected[k]=v;
                    continue;
                }
                if(['nxGamepad','hatSkins','collapsed','native','nativeKeybinds'].includes(k)){
                    const sub={...(cur[k]||{})};
                    for(const [key,val] of Object.entries(v)){
                        const lateNative=(k==='native'||k==='nativeKeybinds')&&!own(before[k],key);
                        if(force||(!own(original[k],key)&&(lateNative||same(sub[key],before[k]?.[key]))))sub[key]=val;
                    }
                    selected[k]=sub;
                }else if(force||(!own(original,k)&&same(cur[k],before[k])))selected[k]=v;
            }
            result.preferences=selected;
        }
        return result;
    }
    let nxGlobalHudLanguageDefault=false;
    function nxHudApply(next,force=false){
        const current=nxHudSnapshot(),p=next.preferences,oldLock=cfg.serverLock;
        const changed=(k)=>force||JSON.stringify(p?.[k])!==JSON.stringify(current?.preferences?.[k]);
        for(const k of nxHudBoolKeys)if(k!=='gamepadButtonHud')cfg[k]=next[k];
        if(nxPadConfig().buttonHud!==next.gamepadButtonHud)cfg.nxGamepad={...nxPadConfig(),buttonHud:next.gamepadButtonHud};
        Object.assign(nxSkidLmao,next.skid);
        if(p){
            if(Object.prototype.hasOwnProperty.call(p,'hudLanguage')&&changed('hudLanguage'))nxGlobalHudLanguageDefault=!force&&!nxGlobalEnums.hudLanguage.includes(cfg.hudLanguage);
            for(const k of [...nxGlobalBool,...Object.keys(nxGlobalEnums),...nxGlobalKeys,'upgradeDelayMs','creatorFoodHoldMs','visualRank','musicPlaylist','nxMobileDockPosition','peerHatPosition'])
                if(Object.prototype.hasOwnProperty.call(p,k)&&changed(k))cfg[k]=p[k];
            if(p.native&&changed('native'))nxGlobalNativeApply(p.native,force);
            if(p.nativeKeybinds&&changed('nativeKeybinds')){
                const old=read('keybinds'),nextKeys=Array.isArray(old)?old.slice():Object.keys(old).length?{...old}:[];
                for(const [k,v] of Object.entries(p.nativeKeybinds))nextKeys[k]=v;
                try{localStorage.setItem('keybinds',JSON.stringify(nextKeys));}catch{}
            }
            if(p.rankCalibration&&changed('rankCalibration')&&nxRankCalValid(p.rankCalibration)){
                nxRankCal={...p.rankCalibration};nxRankCalStored=false;nxRankCalSamples=[];nxRankCalAt=-Infinity;
                try{localStorage.setItem(NX_RANK_CAL_KEY,JSON.stringify(nxRankCal));nxRankCalStored=true;}catch{}
                nxRankCalStatus();
            }
            if(p.nxGamepad&&changed('nxGamepad')){
                nxPadCancelLearn();nxPadStop(nxPadState);
                cfg.nxGamepad={...nxPadConfig(),...p.nxGamepad,buttonHud:next.gamepadButtonHud};
            }
            if(p.hatSkins&&changed('hatSkins')){
                cfg.hatSkins={...cfg.hatSkins};
                for(const [id,skin] of Object.entries(p.hatSkins)){
                    if(!force&&skin===current?.preferences?.hatSkins?.[id])continue;
                    if(skin==='original'||nxHatCatalog.get(Number(id))?.some(x=>x.id===skin))cfg.hatSkins[id]=skin;
                }
            }
            if(p.winterHatSkin&&changed('winterHatSkin')&&validWinterSkin(p.winterHatSkin))cfg.winterHatSkin=p.winterHatSkin;
            if(p.hatSkinFavorites&&changed('hatSkinFavorites'))cfg.hatSkinFavorites=[...new Set([...p.hatSkinFavorites,...nxSkinFavorites().filter(x=>/:u-[a-f0-9]{32}$/.test(x))])].slice(0,512);
            if(p.collapsed&&changed('collapsed'))cfg.collapsed={...cfg.collapsed,...p.collapsed};
            if(!cfg.autoPowerMill&&millJob)cancelMill();
            if(cfg.autoBuyHats&&changed('autoBuyHats'))retryMissingHats();
        }
        save();setupGameTheme();setupHomeTheme();setupHatShop();renderPlayerArrow();nxSkidWake();syncUI();
        for(const el of document.querySelectorAll('[data-skid-key]')){
            const v=nxSkidLmao[el.dataset.skidKey];if(el.type==='checkbox')el.checked=v;else el.value=v;
        }
        const pad=document.querySelector('[data-nx-hud-button-toggle]');if(pad)pad.checked=next.gamepadButtonHud;
        if(p){
            if(oldLock!==cfg.serverLock){lockedSelection=null;lockedSelect=null;}
            syncServerLock();renderServerList();
            nxPadRefreshBindings();
            const rankSelect=get('nx-visual-rank');if(rankSelect?.nxRefreshGlobal)rankSelect.nxRefreshGlobal();
            const rankSide=document.querySelector('[data-nx-rank-side]');if(rankSide)rankSide.value=cfg.rankFallbackSide||'auto';
            const music=get('nx-music-url');if(music&&changed('musicPlaylist'))music.value=nxMusicUrl(cfg.musicPlaylist);
            if(changed('visualRank')||changed('rankCalibration')){nxRankSchedule();peerTick();}
            positionPeerHatList();
            if(changed('hudLanguage')){nxLangRefresh();nxNoticeRender();}
            if(changed('showUpgradeHudButton')||changed('rememberUpgrades'))upgradeHudTick();
            const panel=get('pop-settings');if(panel)setupSlate(panel,panel.querySelector('#settingsContentContainer,.pop-settings-content')||panel);
            for(const el of document.querySelectorAll('[data-nx-pad-pref]')){const v=nxPadConfig()[el.dataset.nxPadPref];if(el.type==='checkbox')el.checked=!!v;else el.value=v;}
            if(document.documentElement){nxHatShopUi();patchWinterHatUi();}
            const hat=get('aio-hat-skins');if(hat?.nxRefreshGlobal)hat.nxRefreshGlobal();
            const check=get('aio-auto-hat-buy');if(check)check.checked=!!cfg.autoBuyHats;
            for(const group of document.querySelectorAll('#pop-settings [data-aio-group]')){
                const heading=group.querySelector(':scope > .aio-heading');if(!heading)continue;
                const collapsed=!!cfg.collapsed[group.dataset.aioGroup];
                group.classList.toggle('aio-collapsed',collapsed);
                heading.textContent=(collapsed?'▸ ':'▾ ')+group.dataset.aioGroup;heading.setAttribute('aria-expanded',String(!collapsed));
            }
    
        }
    }
    async function nxHudFetch(requireV3=false){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
        try{
            const r=await fetch(new URL('../hud-defaults',SECRET_ENDPOINT),{credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!r.ok)throw Error('Global defaults unavailable ('+r.status+')');
            const data=await r.json();if(requireV3&&(data.schema!==2||(!Number.isInteger(data.settingsRevision)||data.settingsRevision<4)))throw Error('Deploy the updated Cloudflare Worker first.');if(data.defaults===null)return null;
            const cleaned=nxHudClean(data.defaults);if(!cleaned)throw Error('Invalid global defaults');
            return cleaned;
        }finally{clearTimeout(timer);}
    }
    let nxGlobalDefaultsPending=true;
    async function nxHudInitial(){
        try{
            const baseline=nxHudSnapshot();if(!baseline)return;
            const remote=await nxHudFetch();if(!remote)return;
            const current=nxHudSnapshot();if(!current)return;
            const original={...stored,native:{...nxGlobalNativeClean(nxGlobalOriginalNative)},nativeKeybinds:nxGlobalNativeKeys(nxGlobalOriginalKeys),rankCalibration:nxRankInitialCal.cal?.source==='preset'?undefined:nxRankInitialCal.cal};
            // A language selected while the defaults request was in flight is a local choice.
            if(nxGlobalEnums.hudLanguage.includes(cfg.hudLanguage))original.hudLanguage=cfg.hudLanguage;
            for(const id of nxGlobalNativeTouched)original.native[id]=true;
            if(nxGlobalKeysTouched)Object.assign(original.nativeKeybinds,current.preferences.nativeKeybinds);
            const next=nxHudChoose(current,remote,original,baseline);
            if(JSON.stringify(next)!==JSON.stringify(current))nxHudApply(next);
        }catch{/* Offline or older Worker: keep local settings. */}
        finally{nxGlobalDefaultsPending=false;}
    }
    function nxHudCard(admin=false){
        const card=document.createElement('div');card.className='aio-appearance-card';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='Global settings';
        const note=document.createElement('p');note.textContent=admin?'Publish NEXUS and supported native game preferences as defaults. Pack Builder files, personal sharing permission and private data are not included.':'Use the creator’s global settings. Supported NEXUS and game preferences will be replaced; sharing permission stays unchanged. Native keybinds may need a reload.';
        const button=document.createElement('button');button.type='button';button.className='aio-bind';button.textContent=admin?'Save all settings as global default':'Use global defaults';
        const status=document.createElement('p');status.setAttribute('role','status');
        button.onclick=async()=>{
            if(admin&&(!secretAuthorized||!secretToken()))return;
            if(!window.confirm(admin?'Publish your current NEXUS settings as global defaults?':'Replace your NEXUS preferences with the global defaults?'))return;
            button.disabled=true;setText(status,admin?'Publishing…':'Loading…');
            try{
                if(admin){
                    await nxHudFetch(true);
                    const defaults=nxHudSnapshot(true);if(!defaults)throw Error('Invalid settings');
                    const r=await secretRequest('hud-defaults',{token:secretToken(),defaults});
                    if(!r.ok){if(r.status===401){secretStore('');secretSetAuthorized(false);}throw Error('Publish failed ('+(r.status||'unknown')+')');}
                    const saved=await nxHudFetch(true);
                    if(!saved||JSON.stringify(saved)!==JSON.stringify(defaults))throw Error('Could not verify saved defaults.');
                    setText(status,'Global settings published.');
                }else{
                    const remote=await nxHudFetch();if(!remote){setText(status,'No global defaults published yet.');return;}
                    nxHudApply(remote,true);setText(status,'Global settings applied. Native keybinds may need a reload.');
                }
            }catch(e){setText(status,String(e?.message||e));}
            finally{button.disabled=false;}
        };
        card.append(title,note,button,status);return card;
    }


    const nxNoticeVersion=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2,3}$/.test(v);
    function nxVersionCompare(a,b){
        if(!nxNoticeVersion(a)||!nxNoticeVersion(b))return 0;
        const x=a.split('.').map(Number),y=b.split('.').map(Number);
        for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return Math.sign(d);}return 0;
    }

    const nxUpdateRaw='https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js';
    const NX_NOTICE_ACK_KEY='NEXUS.updateNotice.ack.v1';
    let nxNoticeBusy=false,nxNoticeNext=0,nxNoticePending=null,nxNoticeInstallVersion=null,nxNoticeAckMemory=null,nxNoticeDeathTimer=null;
    function nxNoticeLink(version){return nxUpdateRaw+'?v='+encodeURIComponent(version);}
    function nxNoticeShouldShow(version,current,dismissed){
        return nxNoticeVersion(version)&&nxNoticeVersion(current)&&nxVersionCompare(version,current)>0&&(!nxNoticeVersion(dismissed)||nxVersionCompare(version,dismissed)>0);
    }
    function nxNoticeMax(a,b){
        if(!nxNoticeVersion(a))return nxNoticeVersion(b)?b:null;
        return nxNoticeVersion(b)&&nxVersionCompare(b,a)>0?b:a;
    }
    function nxNoticeAcknowledged(){
        let saved=null;try{saved=localStorage.getItem(NX_NOTICE_ACK_KEY);}catch{}
        return nxNoticeMax(nxNoticeMax(saved,nxNoticeAckMemory),cfg.dismissedUpdateVersion);
    }
    function nxNoticeAcknowledge(version){
        if(!nxNoticeVersion(version))return;
        const latest=nxNoticeMax(version,nxNoticeAcknowledged());
        nxNoticeAckMemory=latest;
        // Acknowledge the announcement, not installation. Persist separately
        // from the settings object so another game tab cannot overwrite it.
        try{localStorage.setItem(NX_NOTICE_ACK_KEY,latest);}catch{}
        cfg.dismissedUpdateVersion=latest;save();
    }
    async function nxNoticeFetch(url,timeout=6000){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
        try{
            const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!r.ok)throw Error('Request failed ('+r.status+')');
            return await r.text();
        }finally{clearTimeout(timer);}
    }
    function nxNoticeMenuReady(){
        return !alive&&(visible(get('homepage'))||visible(get('pop-death')));
    }
    function nxNoticeLifeChanged(died){
        if(nxNoticeDeathTimer!==null){clearTimeout(nxNoticeDeathTimer);nxNoticeDeathTimer=null;}
        // Reuse the already fetched announcement immediately. The native
        // death UI may be revealed after the network packet is processed.
        nxNoticeRender();
        if(!died||alive||document.hidden)return;
        void nxNoticePoll(true);
        const until=performance.now()+6000;
        function waitForMenu(){
            nxNoticeDeathTimer=null;
            if(alive||document.hidden)return;
            nxNoticeRender();
            if((!nxNoticeMenuReady()||document.querySelector('dialog[open]'))&&performance.now()<until)
                nxNoticeDeathTimer=setTimeout(waitForMenu,100);
        }
        if(!nxNoticeMenuReady()||document.querySelector('dialog[open]'))
            nxNoticeDeathTimer=setTimeout(waitForMenu,0);
    }
    function nxNoticeRender(){
        const old=get('nx-update-notice');
        const version=nxNoticePending,ack=nxNoticeAcknowledged();
        if(nxNoticeInstallVersion!==version||nxNoticeVersion(ack)&&nxVersionCompare(ack,version)>0)nxNoticeInstallVersion=null;
        const installing=nxNoticeVersion(version)&&nxNoticeInstallVersion===version;
        if(!nxNoticeShouldShow(version,NX_VERSION,installing?null:ack)){
            nxNoticeInstallVersion=null;old?.remove();return;
        }
        if(!document.body||document.hidden||document.querySelector('dialog[open]')||(!alive&&!nxNoticeMenuReady())){old?.remove();return;}
        const phase=installing?'installing':'available',mode=alive?'match':'menu',lang=nxHudLanguage();
        if(old?.dataset.version===version&&old.dataset.phase===phase&&old.dataset.mode===mode&&old.dataset.language===lang)return;
        old?.remove();
        const box=document.createElement('aside');box.id='nx-update-notice';box.setAttribute('role','status');
        box.dataset.version=version;box.dataset.phase=phase;box.dataset.mode=mode;box.dataset.language=lang;
        box.style.cssText='position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483640;width:min(420px,calc(100vw - 28px));box-sizing:border-box;padding:14px;background:#1f303d;color:#eef4f7;border:1px solid #658091;border-radius:12px;box-shadow:0 6px 24px #0005;font:14px/1.5 system-ui,sans-serif;text-align:left';
        // During a match, show a compact passive notification. No controls,
        // focus capture, or reload: clicks pass through to the game.
        if(mode==='match'){
            box.style.cssText+=';pointer-events:none;width:max-content;max-width:calc(100vw - 120px);padding:6px 12px;border-radius:8px;font-size:12px;text-align:center';
            box.setAttribute('aria-live','polite');
            const message=document.createElement('span');
            message.textContent=installing?'NEXUS '+version+' — finish update after the match.':'NEXUS '+version+' available — update after the match.';
            box.append(message);document.body.append(box);return;
        }
        const title=document.createElement('strong');title.textContent=nxLangText(installing?'Finish NEXUS update':'NEXUS update available');
        const text=document.createElement('p');text.textContent=installing
            ?'After installing '+version+' in your userscript manager, reload this game tab. It is still running '+NX_VERSION+'.'
            :'Version '+version+' is ready (running '+NX_VERSION+'). Update before your next match.';
        const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
        const link=document.createElement('a');link.textContent=nxLangText(installing?'Open installer again':'Update NEXUS');link.href=nxNoticeLink(version);link.target='_blank';link.rel='noopener noreferrer';
        const reload=document.createElement('button');reload.type='button';reload.textContent=nxLangText('Reload game');
        const later=document.createElement('button');later.type='button';later.textContent=nxLangText('Later');
        for(const el of [link,reload,later])el.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 12px;border:1px solid #658091;border-radius:7px;background:#2c4354;color:#eef4f7;font:600 14px system-ui;text-decoration:none;cursor:pointer';
        // Opening the installer acknowledges this announcement only.
        // Keep the finish prompt in this page, not after a full navigation.
        link.addEventListener('click',()=>{
            if(nxNoticePending!==version||!nxNoticeShouldShow(version,NX_VERSION,null))return;
            nxNoticeAcknowledge(version);nxNoticeInstallVersion=version;setTimeout(nxNoticeRender,0);
        });
        reload.onclick=()=>{
            if(document.hidden||!nxNoticeMenuReady()||document.querySelector('dialog[open]'))return;
            nxNoticeAcknowledge(version);nxNoticeInstallVersion=null;box.remove();window.location.reload();
        };
        later.onclick=()=>{nxNoticeAcknowledge(version);nxNoticeInstallVersion=null;box.remove();};
        for(const type of ['pointerdown','pointerup','mousedown','mouseup','click'])box.addEventListener(type,e=>e.stopPropagation());
        actions.append(link);if(installing)actions.append(reload);actions.append(later);box.append(title,text,actions);document.body.append(box);
    }
    async function nxNoticePoll(force=false){
        if(document.hidden)return;
        nxNoticeRender();
        // Only explicit lifecycle calls bypass the schedule. Focus/load
        // Event objects must not accidentally force a network request.
        if(nxNoticeBusy||(force!==true&&Date.now()<nxNoticeNext))return;
        // A visible client checks continuously, even while playing. Jitter
        // spreads requests across clients; the existing 5s timer bounds delay.
        nxNoticeBusy=true;nxNoticeNext=Date.now()+30000+Math.floor(Math.random()*5000);
        try{
            const data=JSON.parse(await nxNoticeFetch(new URL('../update-notice',SECRET_ENDPOINT)));
            nxNoticePending=nxNoticeVersion(data.version)?data.version:null;
            nxNoticeRender();
        }catch{/* Old Worker or offline: notifications are optional. */}
        finally{nxNoticeBusy=false;}
    }
    function nxNoticeCard(){
        const card=document.createElement('div');card.className='aio-appearance-card';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='Update notification';
        const note=document.createElement('p');note.textContent='Notify users running an older NEXUS version. A compact notice appears during matches; update controls appear in the main menu.';
        const button=document.createElement('button');button.type='button';button.className='aio-bind';button.textContent='Send update notification';
        const status=document.createElement('p');status.setAttribute('role','status');
        button.onclick=async()=>{
            if(!secretAuthorized||!secretToken())return;
            button.disabled=true;setText(status,'Checking published version…');
            try{
                const raw=await nxNoticeFetch('https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/NEXUS.meta.js?t='+Date.now());
                const version=raw.match(/^\/\/\s*@version\s+(\S+)\s*$/m)?.[1];
                if(!nxNoticeVersion(version)||nxVersionCompare(version,NX_VERSION)<0)throw Error('Could not verify published version.');
                if(!window.confirm('Notify users to update to NEXUS '+version+'?')){setText(status,'Cancelled.');return;}
                if(!secretAuthorized||!secretToken())return;
                const r=await secretRequest('update-notice',{token:secretToken(),version});
                if(!r.ok){if(r.status===401){secretStore('');secretSetAuthorized(false);}throw Error('Notification failed ('+(r.status||'unknown')+')');}
                const saved=JSON.parse(await nxNoticeFetch(new URL('../update-notice',SECRET_ENDPOINT)));
                if(saved.version!==version)throw Error('Could not verify notification.');
                setText(status,'Update '+version+' notification published.');
            }catch(e){setText(status,String(e?.message||e));}
            finally{button.disabled=false;}
        };
        card.append(title,note,button,status);return card;
    }

    // Localize displayed NEXUS and native settings text. Internal IDs,
    // values, event handlers and encrypted module contents stay unchanged.
    const NX_HUD_LANGUAGES={en:'English',pt:'Português',es:'Español',de:'Deutsch',fr:'Français',ru:'Русский',tr:'Türkçe',pl:'Polski',it:'Italiano',uk:'Українська'};
    const NX_HUD_LANGUAGE_ORDER=Object.keys(NX_HUD_LANGUAGES).filter(code=>code!=='en');
    const NX_HUD_TRANSLATIONS=new Map([["Language",["Idioma","Idioma","Sprache","Langue","Язык","Dil","Język","Lingua","Мова"]],["Automation",["Automação","Automatización","Automatisierung","Automatisation","Автоматизация","Otomasyon","Automatyzacja","Automazione","Автоматизація"]],["Game HUD",["HUD do jogo","HUD del juego","Spiel-HUD","HUD du jeu","HUD игры","Oyun HUD'u","HUD gry","HUD di gioco","HUD гри"]],["Hat skins",["Skins de chapéus","Skins de sombreros","Hut-Skins","Skins de chapeaux","Скины шляп","Şapka görünümleri","Skórki kapeluszy","Skin dei cappelli","Скіни капелюхів"]],["Keybinds",["Atalhos","Atajos","Tastenbelegung","Raccourcis","Клавиши","Tuş atamaları","Skróty klawiszowe","Tasti rapidi","Клавіші"]],["Custom keybinds",["Atalhos personalizados","Atajos personalizados","Eigene Tastenbelegung","Raccourcis personnalisés","Свои клавиши","Özel tuş atamaları","Własne skróty","Tasti personalizzati","Власні клавіші"]],["Gamepad",["Controle","Mando","Controller","Manette","Геймпад","Oyun kumandası","Kontroler","Controller","Геймпад"]],["Sounds",["Sons","Sonidos","Töne","Sons","Звуки","Sesler","Dźwięki","Suoni","Звуки"]],["Rank",["Ranking","Rango","Rang","Rang","Ранг","Rütbe","Ranga","Grado","Ранг"]],["Game",["Jogo","Juego","Spiel","Jeu","Игра","Oyun","Gra","Gioco","Гра"]],["Game language",["Idioma do jogo","Idioma del juego","Spielsprache","Langue du jeu","Язык игры","Oyun dili","Język gry","Lingua del gioco","Мова гри"]],["Graphics",["Gráficos","Gráficos","Grafik","Graphismes","Графика","Grafikler","Grafika","Grafica","Графіка"]],["Texture Packs",["Pacotes de texturas","Paquetes de texturas","Texturpakete","Packs de textures","Пакеты текстур","Doku paketleri","Pakiety tekstur","Pacchetti texture","Пакети текстур"]],["Game keybinds",["Teclas do jogo","Teclas del juego","Spiel-Tastenbelegung","Raccourcis du jeu","Клавиши игры","Oyun tuşları","Klawisze gry","Tasti del gioco","Клавіші гри"]],["Audio",["Áudio","Audio","Audio","Audio","Аудио","Ses","Audio","Audio","Аудіо"]],["Sound",["Som","Sonido","Ton","Son","Звук","Ses","Dźwięk","Suono","Звук"]],["Controls",["Controles","Controles","Steuerung","Commandes","Управление","Kontroller","Sterowanie","Comandi","Керування"]],["General",["Geral","General","Allgemein","Général","Общие","Genel","Ogólne","Generale","Загальні"]],["Gameplay",["Jogabilidade","Jugabilidad","Gameplay","Jouabilité","Игровой процесс","Oynanış","Rozgrywka","Gameplay","Ігровий процес"]],["Interface",["Interface","Interfaz","Oberfläche","Interface","Интерфейс","Arayüz","Interfejs","Interfaccia","Інтерфейс"]],["Categories",["Categorias","Categorías","Kategorien","Catégories","Категории","Kategoriler","Kategorie","Categorie","Категорії"]],["Close settings",["Fechar configurações","Cerrar ajustes","Einstellungen schließen","Fermer les paramètres","Закрыть настройки","Ayarları kapat","Zamknij ustawienia","Chiudi impostazioni","Закрити налаштування"]],["HUD language",["Idioma do HUD","Idioma del HUD","HUD-Sprache","Langue du HUD","Язык HUD","HUD dili","Język HUD","Lingua HUD","Мова HUD"]],["Choose the language of the NEXUS menu. Changes apply immediately.",["Escolha o idioma do menu NEXUS. As alterações são imediatas.","Elige el idioma del menú NEXUS. Los cambios se aplican al instante.","Wähle die Sprache des NEXUS-Menüs. Änderungen gelten sofort.","Choisissez la langue du menu NEXUS. Les modifications sont immédiates.","Выберите язык меню NEXUS. Изменения вступают в силу сразу.","NEXUS menüsünün dilini seçin. Değişiklikler hemen uygulanır.","Wybierz język menu NEXUS. Zmiany obowiązują natychmiast.","Scegli la lingua del menu NEXUS. Le modifiche sono immediate.","Оберіть мову меню NEXUS. Зміни застосовуються одразу."]],["Server switching lock",["Bloquear troca de servidor","Bloquear cambio de servidor","Serverwechsel sperren","Verrouillage du changement de serveur","Блокировка смены сервера","Sunucu değiştirme kilidi","Blokada zmiany serwera","Blocco cambio server","Блокування зміни сервера"]],["Live server list",["Lista de servidores ao vivo","Lista de servidores en vivo","Live-Serverliste","Liste des serveurs en direct","Список серверов в реальном времени","Canlı sunucu listesi","Lista serwerów na żywo","Elenco server in tempo reale","Список серверів наживо"]],["Startup server",["Servidor inicial","Servidor de inicio","Startserver","Serveur au démarrage","Сервер при запуске","Başlangıç sunucusu","Serwer startowy","Server di avvio","Початковий сервер"]],["Auto-select busiest server",["Selecionar servidor mais cheio","Elegir el servidor más lleno","Vollsten Server automatisch wählen","Choisir le serveur le plus peuplé","Выбирать самый населённый сервер","En kalabalık sunucuyu seç","Wybierz najpełniejszy serwer","Seleziona il server più popolato","Обирати найзаповненіший сервер"]],["Game mode",["Modo de jogo","Modo de juego","Spielmodus","Mode de jeu","Режим игры","Oyun modu","Tryb gry","Modalità di gioco","Режим гри"]],["Region",["Região","Región","Region","Région","Регион","Bölge","Region","Regione","Регіон"]],["Sandbox",["Sandbox","Sandbox","Sandbox","Sandbox","Песочница","Sandbox","Piaskownica","Sandbox","Пісочниця"]],["Classic",["Clássico","Clásico","Klassisch","Classique","Классика","Klasik","Klasyczny","Classica","Класика"]],["Event",["Evento","Evento","Event","Événement","Событие","Etkinlik","Wydarzenie","Evento","Подія"]],["Europe (EU)",["Europa (EU)","Europa (EU)","Europa (EU)","Europe (EU)","Европа (EU)","Avrupa (EU)","Europa (EU)","Europa (EU)","Європа (EU)"]],["USA",["EUA","EE. UU.","USA","États-Unis","США","ABD","USA","USA","США"]],["Asia (AS)",["Ásia (AS)","Asia (AS)","Asien (AS)","Asie (AS)","Азия (AS)","Asya (AS)","Azja (AS)","Asia (AS)","Азія (AS)"]],["Any region",["Qualquer região","Cualquier región","Beliebige Region","Toutes les régions","Любой регион","Herhangi bir bölge","Dowolny region","Qualsiasi regione","Будь-який регіон"]],["Applies on next page load. Manual choices and PLAY take priority.",["Aplicado ao recarregar a página. Escolhas manuais e PLAY têm prioridade.","Se aplica al recargar la página. Las elecciones manuales y PLAY tienen prioridad.","Gilt beim nächsten Laden. Manuelle Auswahl und PLAY haben Vorrang.","Appliqué au prochain chargement. Les choix manuels et PLAY sont prioritaires.","Применяется при следующей загрузке. Ручной выбор и PLAY имеют приоритет.","Sonraki sayfa yüklemesinde uygulanır. Manuel seçimler ve PLAY önceliklidir.","Działa po następnym wczytaniu. Wybór ręczny i PLAY mają priorytet.","Si applica al prossimo caricamento. Le scelte manuali e PLAY hanno la priorità.","Застосовується при наступному завантаженні. Ручний вибір і PLAY мають пріоритет."]],["Remember upgrades",["Lembrar upgrades","Recordar mejoras","Upgrades merken","Mémoriser les améliorations","Запоминать улучшения","Yükseltmeleri hatırla","Zapamiętaj ulepszenia","Ricorda potenziamenti","Запам'ятовувати покращення"]],["Remember upgrades + auto respawn",["Lembrar upgrades + renascer automaticamente","Recordar mejoras + reaparecer automáticamente","Upgrades merken + automatisch wiederbeleben","Mémoriser les améliorations + réapparition auto","Запоминать улучшения + автовозрождение","Yükseltmeleri hatırla + otomatik doğ","Zapamiętaj ulepszenia + automatyczne odrodzenie","Ricorda potenziamenti + rinascita automatica","Запам'ятовувати покращення + автовідродження"]],["Automatically select saved upgrades. Manual choices are unaffected.",["Seleciona upgrades salvos automaticamente. Escolhas manuais não são afetadas.","Selecciona mejoras guardadas automáticamente. No afecta las elecciones manuales.","Gespeicherte Upgrades automatisch wählen. Manuelle Auswahl bleibt unverändert.","Sélectionne les améliorations mémorisées. Les choix manuels restent libres.","Автоматически выбирает сохранённые улучшения. Ручной выбор не меняется.","Kayıtlı yükseltmeleri otomatik seçer. Manuel seçimler etkilenmez.","Automatycznie wybiera zapisane ulepszenia. Nie wpływa na wybór ręczny.","Seleziona i potenziamenti salvati. Le scelte manuali restano invariate.","Автоматично обирає збережені покращення. Ручний вибір не змінюється."]],["Show floating Remember button",["Mostrar botão flutuante de lembrar","Mostrar botón flotante de recordar","Schwebende Merken-Taste anzeigen","Afficher le bouton flottant de mémorisation","Показывать плавающую кнопку запоминания","Hatırlama düğmesini göster","Pokaż pływający przycisk zapamiętywania","Mostra il pulsante mobile di memoria","Показувати плаваючу кнопку запам'ятовування"]],["Selection delay",["Delay de seleção","Retraso de selección","Auswahlverzögerung","Délai de sélection","Задержка выбора","Seçim gecikmesi","Opóźnienie wyboru","Ritardo di selezione","Затримка вибору"]],["Only select when no players are nearby",["Selecionar apenas sem jogadores próximos","Seleccionar solo sin jugadores cercanos","Nur ohne Spieler in der Nähe auswählen","Sélectionner seulement sans joueurs à proximité","Выбирать только без игроков поблизости","Yalnızca yakında oyuncu yokken seç","Wybieraj tylko bez graczy w pobliżu","Seleziona solo senza giocatori vicini","Обирати лише без гравців поблизу"]],["Ready",["Pronto","Listo","Bereit","Prêt","Готово","Hazır","Gotowe","Pronto","Готово"]],["Disabled",["Desativado","Desactivado","Deaktiviert","Désactivé","Отключено","Kapalı","Wyłączone","Disattivato","Вимкнено"]],["Enabled",["Ativado","Activado","Aktiviert","Activé","Включено","Açık","Włączone","Attivato","Увімкнено"]],["Waiting for match",["Aguardando partida","Esperando partida","Warte auf Spiel","En attente de partie","Ожидание матча","Maç bekleniyor","Oczekiwanie na mecz","In attesa della partita","Очікування матчу"]],["Paused · nearby players or awaiting clear area",["Pausado · jogadores próximos ou aguardando área livre","En pausa · jugadores cercanos o esperando zona libre","Pausiert · Spieler in der Nähe oder warte auf freien Bereich","En pause · joueurs proches ou zone à libérer","Пауза · игроки рядом или ожидание свободной зоны","Duraklatıldı · yakında oyuncu var veya alan bekleniyor","Wstrzymano · gracze w pobliżu lub oczekiwanie na wolny obszar","In pausa · giocatori vicini o attesa zona libera","Пауза · гравці поблизу або очікування вільної зони"]],["Hat purchases",["Compra de chapéus","Compra de sombreros","Hutkäufe","Achats de chapeaux","Покупка шляп","Şapka satın alma","Zakup kapeluszy","Acquisto cappelli","Купівля капелюхів"]],["Auto buy all hats (Sandbox)",["Comprar todos os chapéus (Sandbox)","Comprar todos los sombreros (Sandbox)","Alle Hüte kaufen (Sandbox)","Acheter tous les chapeaux (Sandbox)","Автопокупка всех шляп (Песочница)","Tüm şapkaları otomatik al (Sandbox)","Kup wszystkie kapelusze (Piaskownica)","Compra tutti i cappelli (Sandbox)","Автокупівля всіх капелюхів (Пісочниця)"]],["Sandbox only. Buy missing hats automatically, retry unconfirmed purchases with backoff and check ownership after reconnecting. Purchases reduce your score.",["Apenas Sandbox. Compra chapéus faltantes automaticamente e verifica compras após reconectar. Compras reduzem sua pontuação.","Solo Sandbox. Compra sombreros faltantes y verifica las compras al reconectar. Las compras reducen tu puntuación.","Nur Sandbox. Fehlende Hüte automatisch kaufen und Käufe nach Neuverbindung prüfen. Käufe verringern deinen Punktestand.","Sandbox uniquement. Achète les chapeaux manquants, retente les achats non confirmés avec un délai et vérifie les possessions après reconnexion. Les achats réduisent le score.","Только песочница. Покупает недостающие шляпы, повторяет неподтверждённые покупки с задержкой и проверяет наличие после переподключения. Покупки уменьшают счёт.","Yalnızca Sandbox. Eksik şapkaları alır, onaylanmayan alımları gecikmeli tekrarlar ve yeniden bağlanınca sahipliği kontrol eder. Alımlar puanı azaltır.","Tylko piaskownica. Kupuje brakujące kapelusze, ponawia niepotwierdzone zakupy z opóźnieniem i sprawdza posiadanie po ponownym połączeniu. Zakupy zmniejszają wynik.","Solo Sandbox. Acquista i cappelli mancanti, riprova gli acquisti non confermati con attesa e verifica il possesso alla riconnessione. Gli acquisti riducono il punteggio.","Лише пісочниця. Купує відсутні капелюхи, повторює непідтверджені покупки із затримкою та перевіряє наявність після перепідключення. Покупки зменшують рахунок."]],["NEXUS peers",["Jogadores NEXUS","Jugadores NEXUS","NEXUS-Spieler","Joueurs NEXUS","Игроки NEXUS","NEXUS oyuncuları","Gracze NEXUS","Giocatori NEXUS","Гравці NEXUS"]],["Share position and sync skins",["Compartilhar posição e sincronizar skins","Compartir posición y sincronizar skins","Position teilen und Skins synchronisieren","Partager la position et synchroniser les skins","Делиться позицией и синхронизировать скины","Konumu paylaş ve görünümleri eşitle","Udostępniaj pozycję i synchronizuj skórki","Condividi posizione e sincronizza skin","Ділитися позицією та синхронізувати скіни"]],["Show yellow arrows",["Mostrar setas amarelas","Mostrar flechas amarillas","Gelbe Pfeile anzeigen","Afficher les flèches jaunes","Показывать жёлтые стрелки","Sarı okları göster","Pokaż żółte strzałki","Mostra frecce gialle","Показувати жовті стрілки"]],["Show blue arrows",["Mostrar setas azuis","Mostrar flechas azules","Blaue Pfeile anzeigen","Afficher les flèches bleues","Показывать синие стрелки","Mavi okları göster","Pokaż niebieskie strzałki","Mostra frecce blu","Показувати сині стрілки"]],["Share while tab is in background",["Compartilhar em segundo plano","Compartir en segundo plano","Im Hintergrund teilen","Partager en arrière-plan","Делиться в фоновом режиме","Arka planda paylaş","Udostępniaj w tle","Condividi in background","Ділитися у фоновому режимі"]],["See other NEXUS players on your server and share your position and hat skin with them.",["Veja outros jogadores NEXUS no servidor e compartilhe sua posição e skin de chapéu.","Ve otros jugadores NEXUS y comparte tu posición y skin de sombrero.","Sieh andere NEXUS-Spieler und teile Position und Hut-Skin.","Voyez les autres joueurs NEXUS et partagez votre position et votre skin de chapeau.","Видите других игроков NEXUS и делитесь с ними позицией и скином шляпы.","Sunucudaki diğer NEXUS oyuncularını gör, konumunu ve şapka görünümünü paylaş.","Zobacz innych graczy NEXUS i udostępniaj im pozycję oraz skórkę kapelusza.","Vedi gli altri giocatori NEXUS e condividi posizione e skin del cappello.","Бачте інших гравців NEXUS і діліться з ними позицією та скіном капелюха."]],["Connected",["Conectado","Conectado","Verbunden","Connecté","Подключено","Bağlandı","Połączono","Connesso","Підключено"]],["Connecting…",["Conectando…","Conectando…","Verbindung wird hergestellt…","Connexion…","Подключение…","Bağlanıyor…","Łączenie…","Connessione…","Підключення…"]],["Theme",["Tema","Tema","Design","Thème","Тема","Tema","Motyw","Tema","Тема"]],["Main menu theme",["Tema do menu principal","Tema del menú principal","Hauptmenü-Design","Thème du menu principal","Тема главного меню","Ana menü teması","Motyw menu głównego","Tema menu principale","Тема головного меню"]],["In-game theme",["Tema durante o jogo","Tema dentro del juego","Design im Spiel","Thème en jeu","Тема в игре","Oyun içi tema","Motyw w grze","Tema in gioco","Тема в грі"]],["Clean menu",["Menu limpo","Menú limpio","Aufgeräumtes Menü","Menu épuré","Чистое меню","Sade menü","Czyste menu","Menu pulito","Чисте меню"]],["Clean main menu",["Limpar menu principal","Limpiar menú principal","Hauptmenü aufräumen","Épurer le menu principal","Очистить главное меню","Ana menüyü sadeleştir","Uporządkuj menu główne","Semplifica menu principale","Очистити головне меню"]],["Navigation",["Navegação","Navegación","Navigation","Navigation","Навигация","Gezinme","Nawigacja","Navigazione","Навігація"]],["Show top navigation",["Mostrar navegação superior","Mostrar navegación superior","Obere Navigation anzeigen","Afficher la navigation supérieure","Показывать верхнюю навигацию","Üst gezinmeyi göster","Pokaż górną nawigację","Mostra navigazione superiore","Показувати верхню навігацію"]],["Game logo",["Logo do jogo","Logo del juego","Spiel-Logo","Logo du jeu","Логотип игры","Oyun logosu","Logo gry","Logo del gioco","Логотип гри"]],["Account and extras",["Conta e extras","Cuenta y extras","Konto und Extras","Compte et extras","Аккаунт и дополнения","Hesap ve ekler","Konto i dodatki","Account ed extra","Обліковий запис і додатки"]],["Troubleshooting",["Diagnóstico","Diagnóstico","Fehlerbehebung","Dépannage","Диагностика","Sorun giderme","Rozwiązywanie problemów","Risoluzione problemi","Діагностика"]],["Copy HUD diagnostics",["Copiar diagnóstico do HUD","Copiar diagnóstico del HUD","HUD-Diagnose kopieren","Copier le diagnostic HUD","Копировать диагностику HUD","HUD tanılamasını kopyala","Kopiuj diagnostykę HUD","Copia diagnostica HUD","Копіювати діагностику HUD"]],["Copied",["Copiado","Copiado","Kopiert","Copié","Скопировано","Kopyalandı","Skopiowano","Copiato","Скопійовано"]],["Choose where the Slate style is applied.",["Escolha onde aplicar o estilo Slate.","Elige dónde aplicar el estilo Slate.","Wähle, wo das Slate-Design gilt.","Choisissez où appliquer le style Slate.","Выберите, где применяется стиль Slate.","Slate stilinin uygulanacağı yeri seçin.","Wybierz, gdzie zastosować styl Slate.","Scegli dove applicare lo stile Slate.","Оберіть, де застосовувати стиль Slate."]],["Slate styling for the home screen.",["Estilo Slate na tela inicial.","Estilo Slate en la pantalla de inicio.","Slate-Design auf dem Startbildschirm.","Style Slate pour l'accueil.","Стиль Slate для главного экрана.","Ana ekran için Slate stili.","Styl Slate na ekranie głównym.","Stile Slate per la schermata iniziale.","Стиль Slate для головного екрана."]],["Slate styling for the game HUD and menus.",["Estilo Slate no HUD e menus do jogo.","Estilo Slate en el HUD y menús del juego.","Slate-Design für HUD und Spielmenüs.","Style Slate pour le HUD et les menus du jeu.","Стиль Slate для HUD и меню игры.","Oyun HUD'u ve menüler için Slate stili.","Styl Slate dla HUD i menu gry.","Stile Slate per HUD e menu di gioco.","Стиль Slate для HUD і меню гри."]],["All",["Todas","Todas","Alle","Tous","Все","Tümü","Wszystkie","Tutti","Усі"]],["AI",["IA","IA","KI","IA","ИИ","YZ","AI","IA","ШІ"]],["Players",["Jogadores","Jugadores","Spieler","Joueurs","Игроки","Oyuncular","Gracze","Giocatori","Гравці"]],["Community",["Comunidade","Comunidad","Community","Communauté","Сообщество","Topluluk","Społeczność","Comunità","Спільнота"]],["My skins",["Minhas skins","Mis skins","Meine Skins","Mes skins","Мои скины","Görünümlerim","Moje skórki","Le mie skin","Мої скіни"]],["Community skins",["Skins da comunidade","Skins de la comunidad","Community-Skins","Skins de la communauté","Скины сообщества","Topluluk görünümleri","Skórki społeczności","Skin della comunità","Скіни спільноти"]],["Original",["Original","Original","Original","Original","Оригинал","Orijinal","Oryginalna","Originale","Оригінал"]],["Bush Hat",["Chapéu de arbusto","Sombrero de arbusto","Buschhut","Chapeau buisson","Шляпа-куст","Çalı şapkası","Kapelusz krzak","Cappello cespuglio","Капелюх-кущ"]],["Berserker Gear",["Equipamento berserker","Equipo berserker","Berserker-Ausrüstung","Équipement berserker","Снаряжение берсерка","Berserker teçhizatı","Ekwipunek berserkera","Equipaggiamento berserker","Спорядження берсерка"]],["Jungle Gear",["Equipamento da selva","Equipo de jungla","Dschungelausrüstung","Équipement jungle","Снаряжение джунглей","Orman teçhizatı","Ekwipunek dżungli","Equipaggiamento giungla","Спорядження джунглів"]],["Crystal Gear",["Equipamento de cristal","Equipo de cristal","Kristallausrüstung","Équipement cristal","Кристальное снаряжение","Kristal teçhizat","Kryształowy ekwipunek","Equipaggiamento cristallo","Кришталеве спорядження"]],["Spike Gear",["Equipamento de espinhos","Equipo de pinchos","Stachelausrüstung","Équipement à pointes","Шипованное снаряжение","Dikenli teçhizat","Kolczasty ekwipunek","Equipaggiamento chiodato","Шиповане спорядження"]],["Immunity Gear",["Equipamento de imunidade","Equipo de inmunidad","Immunitätsausrüstung","Équipement d'immunité","Снаряжение иммунитета","Bağışıklık teçhizatı","Ekwipunek odporności","Equipaggiamento immunità","Спорядження імунітету"]],["Boost Hat",["Chapéu de velocidade","Sombrero de velocidad","Tempo-Hut","Chapeau de vitesse","Шляпа ускорения","Hız şapkası","Kapelusz przyspieszenia","Cappello velocità","Капелюх прискорення"]],["Apple Hat",["Chapéu de maçã","Sombrero de manzana","Apfelhut","Chapeau pomme","Шляпа-яблоко","Elma şapkası","Kapelusz jabłko","Cappello mela","Капелюх-яблуко"]],["Scuba Gear",["Equipamento de mergulho","Equipo de buceo","Tauchausrüstung","Équipement de plongée","Снаряжение водолаза","Dalış teçhizatı","Ekwipunek nurka","Equipaggiamento subacqueo","Спорядження водолаза"]],["Hood",["Capuz","Capucha","Kapuze","Capuche","Капюшон","Kapüşon","Kaptur","Cappuccio","Каптур"]],["Demolist",["Demolidor","Demoledor","Abrissausrüstung","Démolisseur","Разрушитель","Yıkımcı","Burzyciel","Demolitore","Руйнівник"]],["Winter Hat",["Chapéu de inverno","Sombrero de invierno","Winterhut","Chapeau d'hiver","Зимняя шляпа","Kış şapkası","Zimowy kapelusz","Cappello invernale","Зимовий капелюх"]],["Selected",["Selecionada","Seleccionada","Ausgewählt","Sélectionné","Выбрано","Seçili","Wybrano","Selezionato","Обрано"]],["Add",["Adicionar","Añadir","Hinzufügen","Ajouter","Добавить","Ekle","Dodaj","Aggiungi","Додати"]],["Remove",["Remover","Quitar","Entfernen","Retirer","Удалить","Kaldır","Usuń","Rimuovi","Видалити"]],["Edit copy",["Editar cópia","Editar copia","Kopie bearbeiten","Modifier la copie","Редактировать копию","Kopyayı düzenle","Edytuj kopię","Modifica copia","Редагувати копію"]],["Reload",["Recarregar","Recargar","Neu laden","Recharger","Перезагрузить","Yenile","Przeładuj","Ricarica","Перезавантажити"]],["Publish",["Publicar","Publicar","Veröffentlichen","Publier","Опубликовать","Yayımla","Opublikuj","Pubblica","Опублікувати"]],["Cancel",["Cancelar","Cancelar","Abbrechen","Annuler","Отмена","İptal","Anuluj","Annulla","Скасувати"]],["Loading…",["Carregando…","Cargando…","Lädt…","Chargement…","Загрузка…","Yükleniyor…","Ładowanie…","Caricamento…","Завантаження…"]],["No community skins yet",["Ainda não há skins da comunidade","Aún no hay skins de la comunidad","Noch keine Community-Skins","Aucun skin communautaire pour le moment","Пока нет скинов сообщества","Henüz topluluk görünümü yok","Brak skórek społeczności","Nessuna skin della comunità","Поки немає скінів спільноти"]],["No skins in this category",["Sem skins nesta categoria","Sin skins en esta categoría","Keine Skins in dieser Kategorie","Aucun skin dans cette catégorie","В этой категории нет скинов","Bu kategoride görünüm yok","Brak skórek w tej kategorii","Nessuna skin in questa categoria","У цій категорії немає скінів"]],["Add skins from Community.",["Adicione skins da Comunidade.","Añade skins de la Comunidad.","Skins aus der Community hinzufügen.","Ajoutez des skins depuis Communauté.","Добавьте скины из сообщества.","Topluluktan görünüm ekleyin.","Dodaj skórki ze społeczności.","Aggiungi skin dalla comunità.","Додайте скіни зі спільноти."]],["People icon: local skins for other players, when NEXUS Peers is connected.",["Ícone de pessoas: skins locais para outros jogadores, com NEXUS Peers conectado.","Icono de personas: skins locales para otros jugadores con NEXUS Peers conectado.","Personensymbol: lokale Skins für andere Spieler bei verbundenem NEXUS Peers.","Icône personnes : skins locaux des autres joueurs si NEXUS Peers est connecté.","Значок людей: локальные скины других игроков при подключённом NEXUS Peers.","Kişiler simgesi: NEXUS Peers bağlıyken diğer oyuncular için yerel görünümler.","Ikona osób: lokalne skórki innych graczy przy połączeniu NEXUS Peers.","Icona persone: skin locali per altri giocatori con NEXUS Peers connesso.","Значок людей: локальні скіни інших гравців, якщо NEXUS Peers підключено."]],["Main menu",["Menu principal","Menú principal","Hauptmenü","Menu principal","Главное меню","Ana menü","Menu główne","Menu principale","Головне меню"]],["Settings",["Configurações","Ajustes","Einstellungen","Paramètres","Настройки","Ayarlar","Ustawienia","Impostazioni","Налаштування"]],["Auto PowerMill",["PowerMill automático","PowerMill automático","Automatische PowerMill","PowerMill automatique","Авто PowerMill","Otomatik PowerMill","Automatyczny PowerMill","PowerMill automatico","Авто PowerMill"]],["Press a key",["Pressione uma tecla","Pulsa una tecla","Taste drücken","Appuyez sur une touche","Нажмите клавишу","Bir tuşa basın","Naciśnij klawisz","Premi un tasto","Натисніть клавішу"]],["Enable gamepad",["Ativar controle","Activar mando","Controller aktivieren","Activer la manette","Включить геймпад","Kumandayı etkinleştir","Włącz kontroler","Attiva controller","Увімкнути геймпад"]],["Show pressed buttons on screen",["Mostrar botões pressionados na tela","Mostrar botones pulsados en pantalla","Gedrückte Tasten anzeigen","Afficher les boutons pressés à l'écran","Показывать нажатые кнопки","Basılan düğmeleri ekranda göster","Pokaż wciśnięte przyciski na ekranie","Mostra tasti premuti sullo schermo","Показувати натиснуті кнопки"]],["Cancel remapping",["Cancelar remapeamento","Cancelar reasignación","Neubelegung abbrechen","Annuler la réattribution","Отменить переназначение","Atamayı iptal et","Anuluj zmianę przypisania","Annulla riassegnazione","Скасувати перепризначення"]],["Reset controller to defaults",["Restaurar controle padrão","Restaurar mando predeterminado","Controller zurücksetzen","Rétablir la manette par défaut","Сбросить настройки геймпада","Kumandayı varsayılana sıfırla","Przywróć ustawienia kontrolera","Ripristina controller predefinito","Скинути налаштування геймпада"]],["Advanced / controller diagnostics",["Avançado / diagnóstico do controle","Avanzado / diagnóstico del mando","Erweitert / Controller-Diagnose","Avancé / diagnostic manette","Расширенная диагностика геймпада","Gelişmiş / kumanda tanılama","Zaawansowane / diagnostyka kontrolera","Avanzate / diagnostica controller","Розширена діагностика геймпада"]],["Enable non-standard controller mapping",["Ativar mapeamento não padrão","Activar asignación no estándar","Nicht standardmäßige Belegung aktivieren","Activer le mappage non standard","Включить нестандартную раскладку","Standart dışı kumanda eşlemesini aç","Włącz niestandardowe mapowanie kontrolera","Attiva mappatura non standard","Увімкнути нестандартну розкладку"]],["Invert movement Y",["Inverter movimento Y","Invertir movimiento Y","Bewegung Y umkehren","Inverser le mouvement Y","Инвертировать движение Y","Hareket Y eksenini ters çevir","Odwróć ruch Y","Inverti movimento Y","Інвертувати рух Y"]],["Invert aim Y",["Inverter mira Y","Invertir mira Y","Zielen Y umkehren","Inverser la visée Y","Инвертировать прицел Y","Nişan Y eksenini ters çevir","Odwróć celowanie Y","Inverti mira Y","Інвертувати приціл Y"]],["Sync local avatar with right stick",["Sincronizar avatar com analógico direito","Sincronizar avatar con stick derecho","Avatar mit rechtem Stick synchronisieren","Synchroniser l'avatar avec le stick droit","Синхронизировать аватар с правым стиком","Avatarı sağ çubukla eşitle","Synchronizuj awatar z prawym drążkiem","Sincronizza avatar con stick destro","Синхронізувати аватар із правим стіком"]],["Stick dead zone",["Zona morta do analógico","Zona muerta del stick","Stick-Totzone","Zone morte du stick","Мёртвая зона стика","Çubuk ölü bölgesi","Martwa strefa drążka","Zona morta dello stick","Мертва зона стіка"]],["Move X axis",["Eixo X de movimento","Eje X de movimiento","Bewegung X-Achse","Axe X déplacement","Ось X движения","Hareket X ekseni","Oś X ruchu","Asse X movimento","Вісь X руху"]],["Move Y axis",["Eixo Y de movimento","Eje Y de movimiento","Bewegung Y-Achse","Axe Y déplacement","Ось Y движения","Hareket Y ekseni","Oś Y ruchu","Asse Y movimento","Вісь Y руху"]],["Aim X axis",["Eixo X da mira","Eje X de mira","Zielen X-Achse","Axe X visée","Ось X прицела","Nişan X ekseni","Oś X celowania","Asse X mira","Вісь X прицілу"]],["Aim Y axis",["Eixo Y da mira","Eje Y de mira","Zielen Y-Achse","Axe Y visée","Ось Y прицела","Nişan Y ekseni","Oś Y celowania","Asse Y mira","Вісь Y прицілу"]],["Build slot (3–12)",["Slot de construção (3–12)","Ranura de construcción (3–12)","Bauplatz (3–12)","Emplacement construction (3–12)","Слот строительства (3–12)","İnşa yuvası (3–12)","Slot budowy (3–12)","Slot costruzione (3–12)","Слот будівництва (3–12)"]],["Visual aim correction (only appearance)",["Correção visual da mira (apenas aparência)","Corrección visual de mira (solo apariencia)","Visuelle Zielkorrektur (nur Aussehen)","Correction visuelle de visée (apparence seule)","Коррекция прицела (только визуальная)","Görsel nişan düzeltmesi (yalnızca görünüm)","Korekta celowania (tylko wygląd)","Correzione visiva mira (solo aspetto)","Корекція прицілу (лише вигляд)"]],["Pressed: none",["Pressionados: nenhum","Pulsados: ninguno","Gedrückt: keine","Pressés : aucun","Нажато: ничего","Basılan: yok","Wciśnięte: brak","Premuti: nessuno","Натиснуто: нічого"]],["Gamepad paused.",["Controle pausado.","Mando en pausa.","Controller pausiert.","Manette en pause.","Геймпад на паузе.","Kumanda duraklatıldı.","Kontroler wstrzymany.","Controller in pausa.","Геймпад на паузі."]],["Gamepad disabled.",["Controle desativado.","Mando desactivado.","Controller deaktiviert.","Manette désactivée.","Геймпад отключён.","Kumanda kapalı.","Kontroler wyłączony.","Controller disattivato.","Геймпад вимкнено."]],["No controller detected. Press a button after connecting.",["Nenhum controle detectado. Pressione um botão após conectar.","No se detectó mando. Pulsa un botón tras conectarlo.","Kein Controller erkannt. Nach dem Verbinden Taste drücken.","Aucune manette détectée. Appuyez sur un bouton après connexion.","Геймпад не найден. Нажмите кнопку после подключения.","Kumanda bulunamadı. Bağladıktan sonra bir düğmeye basın.","Nie wykryto kontrolera. Naciśnij przycisk po podłączeniu.","Nessun controller rilevato. Premi un tasto dopo il collegamento.","Геймпад не знайдено. Натисніть кнопку після підключення."]],["YouTube playlist",["Playlist do YouTube","Lista de YouTube","YouTube-Wiedergabeliste","Playlist YouTube","Плейлист YouTube","YouTube oynatma listesi","Playlista YouTube","Playlist YouTube","Плейлист YouTube"]],["Playlist URL or ID",["URL ou ID da playlist","URL o ID de la lista","Playlist-URL oder ID","URL ou ID de playlist","URL или ID плейлиста","Liste URL'si veya kimliği","URL lub ID playlisty","URL o ID playlist","URL або ID плейлиста"]],["Play playlist",["Reproduzir playlist","Reproducir lista","Playlist abspielen","Lire la playlist","Воспроизвести плейлист","Listeyi oynat","Odtwórz playlistę","Riproduci playlist","Відтворити плейлист"]],["Stop",["Parar","Detener","Stopp","Arrêter","Остановить","Durdur","Zatrzymaj","Ferma","Зупинити"]],["Open on YouTube",["Abrir no YouTube","Abrir en YouTube","Auf YouTube öffnen","Ouvrir sur YouTube","Открыть на YouTube","YouTube'da aç","Otwórz na YouTube","Apri su YouTube","Відкрити на YouTube"]],["Playlist saved.",["Playlist salva.","Lista guardada.","Playlist gespeichert.","Playlist enregistrée.","Плейлист сохранён.","Liste kaydedildi.","Playlista zapisana.","Playlist salvata.","Плейлист збережено."]],["Visual rank",["Rank visual","Rango visual","Visueller Rang","Rang visuel","Визуальный ранг","Görsel rütbe","Ranga wizualna","Grado visivo","Візуальний ранг"]],["Fake rank",["Rank falso","Rango falso","Fake-Rang","Faux rang","Поддельный ранг","Sahte rütbe","Fałszywa ranga","Grado fittizio","Підроблений ранг"]],["Off",["Desligado","Desactivado","Aus","Désactivé","Выкл.","Kapalı","Wył.","Disattivato","Вимк."]],["Rank calibration",["Calibração de rank","Calibración de rango","Rangkalibrierung","Calibrage du rang","Калибровка ранга","Rütbe kalibrasyonu","Kalibracja rangi","Calibrazione grado","Калібрування рангу"]],["Fallback side",["Lado alternativo","Lado alternativo","Ausweichseite","Côté de secours","Резервная сторона","Yedek taraf","Strona zastępcza","Lato alternativo","Резервний бік"]],["Auto (right)",["Auto (direita)","Auto (derecha)","Auto (rechts)","Auto (droite)","Авто (справа)","Oto (sağ)","Auto (prawo)","Auto (destra)","Авто (праворуч)"]],["Right",["Direita","Derecha","Rechts","Droite","Справа","Sağ","Prawo","Destra","Праворуч"]],["Left",["Esquerda","Izquierda","Links","Gauche","Слева","Sol","Lewo","Sinistra","Ліворуч"]],["Restore defaults",["Restaurar padrões","Restaurar valores","Standards wiederherstellen","Rétablir les valeurs par défaut","Восстановить настройки","Varsayılanları geri yükle","Przywróć domyślne","Ripristina predefiniti","Відновити типові"]],["Copy measurements",["Copiar medidas","Copiar medidas","Messwerte kopieren","Copier les mesures","Копировать измерения","Ölçümleri kopyala","Kopiuj pomiary","Copia misure","Копіювати вимірювання"]],["HUD & UI",["HUD e interface","HUD e interfaz","HUD & Oberfläche","HUD et interface","HUD и интерфейс","HUD ve arayüz","HUD i interfejs","HUD e interfaccia","HUD та інтерфейс"]],["Ping / FPS",["Ping / FPS","Ping / FPS","Ping / FPS","Ping / FPS","Пинг / FPS","Ping / FPS","Ping / FPS","Ping / FPS","Пінг / FPS"]],["Performance HUD",["HUD de desempenho","HUD de rendimiento","Leistungs-HUD","HUD de performances","HUD производительности","Performans HUD'u","HUD wydajności","HUD prestazioni","HUD продуктивності"]],["Player Shadows",["Sombras dos jogadores","Sombras de jugadores","Spielerschatten","Ombres des joueurs","Тени игроков","Oyuncu gölgeleri","Cienie graczy","Ombre dei giocatori","Тіні гравців"]],["Edge Blur",["Desfoque das bordas","Desenfoque de bordes","Randunschärfe","Flou des bords","Размытие краёв","Kenar bulanıklığı","Rozmycie krawędzi","Sfocatura bordi","Розмиття країв"]],["Overlays",["Sobreposições","Superposiciones","Einblendungen","Superpositions","Наложения","Katmanlar","Nakładki","Sovrapposizioni","Накладання"]],["Arrows",["Setas","Flechas","Pfeile","Flèches","Стрелки","Oklar","Strzałki","Frecce","Стрілки"]],["Arrow size",["Tamanho das setas","Tamaño de flechas","Pfeilgröße","Taille des flèches","Размер стрелок","Ok boyutu","Rozmiar strzałek","Dimensione frecce","Розмір стрілок"]],["Enemy color",["Cor do inimigo","Color enemigo","Gegnerfarbe","Couleur ennemie","Цвет врагов","Düşman rengi","Kolor wroga","Colore nemico","Колір ворогів"]],["Ally color",["Cor do aliado","Color aliado","Verbündetenfarbe","Couleur alliée","Цвет союзников","Müttefik rengi","Kolor sojusznika","Colore alleato","Колір союзників"]],["Item Counter",["Contador de itens","Contador de objetos","Gegenstandszähler","Compteur d'objets","Счётчик предметов","Eşya sayacı","Licznik przedmiotów","Contatore oggetti","Лічильник предметів"]],["Counter color",["Cor do contador","Color del contador","Zählerfarbe","Couleur du compteur","Цвет счётчика","Sayaç rengi","Kolor licznika","Colore contatore","Колір лічильника"]],["Full counter color",["Cor do contador cheio","Color del contador lleno","Farbe bei vollem Zähler","Couleur du compteur plein","Цвет полного счётчика","Dolu sayaç rengi","Kolor pełnego licznika","Colore contatore pieno","Колір повного лічильника"]],["Spike Markers",["Marcadores de espinhos","Marcadores de pinchos","Stachelmarkierungen","Marqueurs de pointes","Метки шипов","Diken işaretleri","Znaczniki kolców","Indicatori spuntoni","Мітки шипів"]],["Marker size",["Tamanho do marcador","Tamaño del marcador","Markergröße","Taille des marqueurs","Размер меток","İşaret boyutu","Rozmiar znaczników","Dimensione indicatori","Розмір міток"]],["My structures",["Minhas construções","Mis estructuras","Meine Bauten","Mes structures","Мои постройки","Yapılarım","Moje budowle","Le mie strutture","Мої споруди"]],["Ally structures",["Construções aliadas","Estructuras aliadas","Verbündete Bauten","Structures alliées","Постройки союзников","Müttefik yapıları","Budowle sojuszników","Strutture alleate","Споруди союзників"]],["Enemy structures",["Construções inimigas","Estructuras enemigas","Feindliche Bauten","Structures ennemies","Постройки врагов","Düşman yapıları","Budowle wrogów","Strutture nemiche","Споруди ворогів"]],["Spinning Spikes",["Espinhos giratórios","Pinchos giratorios","Drehende Stacheln","Pointes tournantes","Вращающиеся шипы","Dönen dikenler","Wirujące kolce","Spuntoni rotanti","Обертові шипи"]],["Spin speed",["Velocidade de rotação","Velocidad de giro","Drehgeschwindigkeit","Vitesse de rotation","Скорость вращения","Dönüş hızı","Prędkość obrotu","Velocità rotazione","Швидкість обертання"]],["Bubbles",["Bolhas","Burbujas","Blasen","Bulles","Пузыри","Baloncuklar","Bańki","Bolle","Бульбашки"]],["Bubble size",["Tamanho das bolhas","Tamaño de burbujas","Blasengröße","Taille des bulles","Размер пузырей","Baloncuk boyutu","Rozmiar baniek","Dimensione bolle","Розмір бульбашок"]],["Bubble speed",["Velocidade das bolhas","Velocidad de burbujas","Blasengeschwindigkeit","Vitesse des bulles","Скорость пузырей","Baloncuk hızı","Prędkość baniek","Velocità bolle","Швидкість бульбашок"]],["Palette",["Paleta","Paleta","Palette","Palette","Палитра","Palet","Paleta","Tavolozza","Палітра"]],["Custom color",["Cor personalizada","Color personalizado","Eigene Farbe","Couleur personnalisée","Свой цвет","Özel renk","Własny kolor","Colore personalizzato","Власний колір"]],["Ambience",["Ambiente","Ambiente","Atmosphäre","Ambiance","Атмосфера","Atmosfer","Atmosfera","Atmosfera","Атмосфера"]],["Night Mode",["Modo noturno","Modo nocturno","Nachtmodus","Mode nuit","Ночной режим","Gece modu","Tryb nocny","Modalità notte","Нічний режим"]],["Darkness",["Escuridão","Oscuridad","Dunkelheit","Obscurité","Темнота","Karanlık","Ciemność","Oscurità","Темрява"]],["Snow",["Neve","Nieve","Schnee","Neige","Снег","Kar","Śnieg","Neve","Сніг"]],["Snow color",["Cor da neve","Color de nieve","Schneefarbe","Couleur de la neige","Цвет снега","Kar rengi","Kolor śniegu","Colore neve","Колір снігу"]],["Drizzle",["Garoa","Llovizna","Nieselregen","Bruine","Морось","Çiseleme","Mżawka","Pioggerella","Мряка"]],["Rain",["Chuva","Lluvia","Regen","Pluie","Дождь","Yağmur","Deszcz","Pioggia","Дощ"]],["Downpour",["Chuva forte","Aguacero","Starkregen","Averse","Ливень","Sağanak","Ulewa","Acquazzone","Злива"]],["Storm",["Tempestade","Tormenta","Sturm","Tempête","Буря","Fırtına","Burza","Tempesta","Буря"]],["Foggy Rain",["Chuva com neblina","Lluvia con niebla","Nebelregen","Pluie brumeuse","Дождь с туманом","Sisli yağmur","Mglisty deszcz","Pioggia nebbiosa","Дощ із туманом"]],["Rain Sound / Thunder",["Som de chuva / trovão","Sonido de lluvia / trueno","Regen / Donner","Son de pluie / tonnerre","Звук дождя / грома","Yağmur sesi / gök gürültüsü","Dźwięk deszczu / grzmotu","Suono pioggia / tuono","Звук дощу / грому"]],["Volume",["Volume","Volumen","Lautstärke","Volume","Громкость","Ses seviyesi","Głośność","Volume","Гучність"]],["Render grid",["Mostrar grade","Mostrar cuadrícula","Raster anzeigen","Afficher la grille","Показывать сетку","Izgarayı göster","Pokaż siatkę","Mostra griglia","Показувати сітку"]],["Disabling can slightly improve game performance",["Desativar pode melhorar um pouco o desempenho do jogo","Desactivar puede mejorar ligeramente el rendimiento","Deaktivieren kann die Spielleistung leicht verbessern","Désactiver peut légèrement améliorer les performances du jeu","Отключение может немного повысить производительность игры","Kapatmak oyun performansını biraz artırabilir","Wyłączenie może nieznacznie poprawić wydajność gry","Disattivare può migliorare leggermente le prestazioni","Вимкнення може трохи покращити продуктивність гри"]],["Show Ping",["Mostrar ping","Mostrar ping","Ping anzeigen","Afficher le ping","Показывать пинг","Ping göster","Pokaż ping","Mostra ping","Показувати пінг"]],["Shows how long it takes for a packet to travel to/from the server",["Mostra quanto tempo um pacote leva para ir e voltar do servidor","Muestra cuánto tarda un paquete en ir y volver del servidor","Zeigt die Laufzeit eines Pakets zum Server und zurück","Indique le temps de trajet aller-retour d'un paquet vers le serveur","Показывает время передачи пакета до сервера и обратно","Paketin sunucuya gidip dönme süresini gösterir","Pokazuje czas przesłania pakietu do serwera i z powrotem","Mostra il tempo di andata e ritorno di un pacchetto al server","Показує час передавання пакета до сервера й назад"]],["Native render",["Renderização nativa","Renderizado nativo","Native Auflösung","Rendu natif","Нативный рендеринг","Doğal çözünürlük","Renderowanie natywne","Rendering nativo","Нативний рендеринг"]],["Render at screen resolution.",["Renderiza na resolução da tela.","Renderiza a la resolución de pantalla.","In Bildschirmauflösung rendern.","Rendu à la résolution de l'écran.","Рендеринг в разрешении экрана.","Ekran çözünürlüğünde işle.","Renderuje w rozdzielczości ekranu.","Renderizza alla risoluzione dello schermo.","Рендеринг у роздільній здатності екрана."]],["Native Friendly Indicator",["Indicador nativo de estruturas próprias","Indicador nativo de estructuras propias","Nativer Eigenbau-Indikator","Indicateur natif des structures alliées","Нативный индикатор своих построек","Yerleşik dost yapı göstergesi","Natywny wskaźnik własnych budowli","Indicatore nativo strutture amiche","Нативний індикатор власних споруд"]],["Show which structures are yours.",["Mostra quais estruturas são suas.","Muestra qué estructuras son tuyas.","Zeigt, welche Bauten dir gehören.","Indique quelles structures vous appartiennent.","Показывает, какие постройки ваши.","Hangi yapıların sana ait olduğunu gösterir.","Pokazuje, które budowle należą do ciebie.","Mostra quali strutture ti appartengono.","Показує, які споруди належать вам."]],["Shadows",["Sombras","Sombras","Schatten","Ombres","Тени","Gölgeler","Cienie","Ombre","Тіні"]],["Adds drop shadows under entities. Disabled by default for performance.",["Adiciona sombras sob as entidades. Desativado por padrão para melhorar o desempenho.","Añade sombras bajo las entidades. Desactivado por defecto por rendimiento.","Fügt Schatten unter Objekten hinzu. Standardmäßig aus Leistungsgründen deaktiviert.","Ajoute des ombres sous les entités. Désactivé par défaut pour les performances.","Добавляет тени под объектами. По умолчанию отключено для производительности.","Varlıkların altına gölge ekler. Performans için varsayılan olarak kapalıdır.","Dodaje cienie pod obiektami. Domyślnie wyłączone dla wydajności.","Aggiunge ombre sotto le entità. Disattivato di default per le prestazioni.","Додає тіні під об'єктами. Типово вимкнено для продуктивності."]],["Show Collisions",["Mostrar colisões","Mostrar colisiones","Kollisionen anzeigen","Afficher les collisions","Показывать коллизии","Çarpışmaları göster","Pokaż kolizje","Mostra collisioni","Показувати колізії"]],["Outline each entity's collision radius. Colour/opacity/width live in the Pack Builder's HUD tab.",["Contorna o raio de colisão de cada entidade. Cor, opacidade e largura ficam na aba HUD do editor de pacotes.","Dibuja el radio de colisión de cada entidad. Color, opacidad y grosor están en la pestaña HUD del editor de paquetes.","Zeigt den Kollisionsradius jedes Objekts. Farbe, Deckkraft und Breite stehen im HUD-Tab des Paketeditors.","Trace le rayon de collision de chaque entité. Couleur, opacité et largeur dans l'onglet HUD de l'éditeur de packs.","Обводит радиус столкновения объектов. Цвет, прозрачность и толщина находятся во вкладке HUD редактора пакетов.","Her varlığın çarpışma yarıçapını çizer. Renk, opaklık ve genişlik paket düzenleyicisinin HUD sekmesindedir.","Obrysowuje promień kolizji każdego obiektu. Kolor, krycie i szerokość są w zakładce HUD edytora pakietów.","Contorna il raggio di collisione di ogni entità. Colore, opacità e larghezza sono nella scheda HUD dell'editor pacchetti.","Окреслює радіус зіткнення об'єктів. Колір, прозорість і ширина містяться на вкладці HUD редактора пакетів."]],["Biome Textures",["Texturas de biomas","Texturas de biomas","Biom-Texturen","Textures de biomes","Текстуры биомов","Biyom dokuları","Tekstury biomów","Texture dei biomi","Текстури біомів"]],["Replace biome background colors with textures from the active texture pack.",["Substitui as cores de fundo dos biomas por texturas do pacote ativo.","Sustituye los colores de fondo de los biomas por texturas del paquete activo.","Ersetzt Biom-Hintergrundfarben durch Texturen des aktiven Pakets.","Remplace les couleurs de fond des biomes par les textures du pack actif.","Заменяет фоновые цвета биомов текстурами активного пакета.","Biyom arka plan renklerini etkin doku paketinin dokularıyla değiştirir.","Zastępuje kolory tła biomów teksturami aktywnego pakietu.","Sostituisce i colori di sfondo dei biomi con le texture del pacchetto attivo.","Замінює фонові кольори біомів текстурами активного пакета."]],["Asset Opacity",["Opacidade dos elementos","Opacidad de elementos","Objektdeckkraft","Opacité des éléments","Непрозрачность объектов","Varlık opaklığı","Krycie elementów","Opacità risorse","Непрозорість об'єктів"]],["Renders every game asset at this opacity. 1 = fully opaque (default).",["Renderiza todos os elementos do jogo com esta opacidade. 1 = totalmente opaco (padrão).","Renderiza todos los elementos con esta opacidad. 1 = totalmente opaco (por defecto).","Rendert alle Spielobjekte mit dieser Deckkraft. 1 = vollständig deckend (Standard).","Affiche tous les éléments du jeu à cette opacité. 1 = totalement opaque (défaut).","Отображает все объекты с этой непрозрачностью. 1 = полностью непрозрачно (по умолчанию).","Tüm oyun varlıklarını bu opaklıkta çizer. 1 = tamamen opak (varsayılan).","Renderuje wszystkie elementy z tym kryciem. 1 = pełne krycie (domyślne).","Renderizza tutte le risorse con questa opacità. 1 = completamente opaco (predefinito).","Відображає всі об'єкти з цією непрозорістю. 1 = повністю непрозоро (типово)."]],["Pack Builder",["Editor de pacotes","Editor de paquetes","Paketeditor","Éditeur de packs","Редактор пакетов","Paket düzenleyici","Edytor pakietów","Editor pacchetti","Редактор пакетів"]],["Browse every asset, recolour and reskin live, then manage your saved packs in the Saves tab.",["Explore todos os elementos, altere cores e skins em tempo real e gerencie os pacotes na aba Salvos.","Explora todos los elementos, cambia colores y apariencias en directo y gestiona los paquetes en la pestaña Guardados.","Durchsuche alle Objekte, ändere Farben und Skins live und verwalte Pakete im Tab Gespeichert.","Parcourez les éléments, modifiez couleurs et skins en direct, puis gérez vos packs dans l'onglet Sauvegardes.","Просматривайте объекты, меняйте цвета и скины в реальном времени и управляйте пакетами во вкладке сохранений.","Varlıklara göz at, renk ve görünümleri anında değiştir, paketlerini Kayıtlar sekmesinde yönet.","Przeglądaj elementy, zmieniaj kolory i skórki na żywo, zarządzaj pakietami w zakładce Zapisane.","Sfoglia le risorse, cambia colori e skin in tempo reale e gestisci i pacchetti nella scheda Salvataggi.","Переглядайте об'єкти, змінюйте кольори й скіни наживо та керуйте пакетами на вкладці збережень."]],["Open",["Abrir","Abrir","Öffnen","Ouvrir","Открыть","Aç","Otwórz","Apri","Відкрити"]],["Close",["Fechar","Cerrar","Schließen","Fermer","Закрыть","Kapat","Zamknij","Chiudi","Закрити"]],["Save",["Salvar","Guardar","Speichern","Enregistrer","Сохранить","Kaydet","Zapisz","Salva","Зберегти"]],["Saves",["Salvos","Guardados","Gespeichert","Sauvegardes","Сохранения","Kayıtlar","Zapisane","Salvataggi","Збереження"]],["Reset",["Redefinir","Restablecer","Zurücksetzen","Réinitialiser","Сбросить","Sıfırla","Resetuj","Ripristina","Скинути"]],["Delete",["Excluir","Eliminar","Löschen","Supprimer","Удалить","Sil","Usuń","Elimina","Видалити"]],["Import",["Importar","Importar","Importieren","Importer","Импорт","İçe aktar","Importuj","Importa","Імпорт"]],["Export",["Exportar","Exportar","Exportieren","Exporter","Экспорт","Dışa aktar","Eksportuj","Esporta","Експорт"]],["Search",["Pesquisar","Buscar","Suchen","Rechercher","Поиск","Ara","Szukaj","Cerca","Пошук"]],["Name",["Nome","Nombre","Name","Nom","Имя","Ad","Nazwa","Nome","Назва"]],["Color",["Cor","Color","Farbe","Couleur","Цвет","Renk","Kolor","Colore","Колір"]],["Colour",["Cor","Color","Farbe","Couleur","Цвет","Renk","Kolor","Colore","Колір"]],["Opacity",["Opacidade","Opacidad","Deckkraft","Opacité","Непрозрачность","Opaklık","Krycie","Opacità","Непрозорість"]],["Width",["Largura","Ancho","Breite","Largeur","Ширина","Genişlik","Szerokość","Larghezza","Ширина"]],["Size",["Tamanho","Tamaño","Größe","Taille","Размер","Boyut","Rozmiar","Dimensione","Розмір"]],["Rotation",["Rotação","Rotación","Drehung","Rotation","Вращение","Dönüş","Obrót","Rotazione","Обертання"]],["Background",["Fundo","Fondo","Hintergrund","Arrière-plan","Фон","Arka plan","Tło","Sfondo","Фон"]],["Assets",["Elementos","Elementos","Objekte","Éléments","Объекты","Varlıklar","Elementy","Risorse","Об'єкти"]],["Textures",["Texturas","Texturas","Texturen","Textures","Текстуры","Dokular","Tekstury","Texture","Текстури"]],["Biomes",["Biomas","Biomas","Biome","Biomes","Биомы","Biyomlar","Biomy","Biomi","Біоми"]],["Music",["Música","Música","Musik","Musique","Музыка","Müzik","Muzyka","Musica","Музика"]],["Sound effects",["Efeitos sonoros","Efectos de sonido","Soundeffekte","Effets sonores","Звуковые эффекты","Ses efektleri","Efekty dźwiękowe","Effetti sonori","Звукові ефекти"]],["Master volume",["Volume geral","Volumen general","Gesamtlautstärke","Volume général","Общая громкость","Ana ses seviyesi","Głośność główna","Volume generale","Загальна гучність"]],["Show FPS",["Mostrar FPS","Mostrar FPS","FPS anzeigen","Afficher les FPS","Показывать FPS","FPS göster","Pokaż FPS","Mostra FPS","Показувати FPS"]],["Primary / confirm",["Primário / confirmar","Primario / confirmar","Primär / bestätigen","Principal / confirmer","Основной / подтвердить","Birincil / onayla","Główna / potwierdź","Primario / conferma","Основний / підтвердити"]],["Secondary / back",["Secundário / voltar","Secundario / volver","Sekundär / zurück","Secondaire / retour","Дополнительный / назад","İkincil / geri","Dodatkowa / wstecz","Secondario / indietro","Додатковий / назад"]],["Attack (hold)",["Atacar (segurar)","Atacar (mantener)","Angriff (halten)","Attaque (maintenir)","Атака (удерживать)","Saldırı (basılı tut)","Atak (przytrzymaj)","Attacco (tieni premuto)","Атака (утримувати)"]],["Select Food",["Selecionar comida","Seleccionar comida","Nahrung wählen","Choisir nourriture","Выбрать еду","Yiyecek seç","Wybierz jedzenie","Seleziona cibo","Обрати їжу"]],["Select Spike",["Selecionar espinho","Seleccionar pincho","Stachel wählen","Choisir pointe","Выбрать шип","Diken seç","Wybierz kolec","Seleziona spuntone","Обрати шип"]],["Select Trap",["Selecionar armadilha","Seleccionar trampa","Falle wählen","Choisir piège","Выбрать ловушку","Tuzak seç","Wybierz pułapkę","Seleziona trappola","Обрати пастку"]],["Auto attack",["Ataque automático","Ataque automático","Autoangriff","Attaque automatique","Автоатака","Otomatik saldırı","Autoatak","Attacco automatico","Автоатака"]],["Select build slot",["Selecionar slot de construção","Seleccionar ranura de construcción","Bauplatz wählen","Choisir emplacement de construction","Выбрать слот строительства","İnşa yuvası seç","Wybierz slot budowy","Seleziona slot costruzione","Обрати слот будівництва"]],["Hat Shop",["Loja de chapéus","Tienda de sombreros","Hutladen","Boutique de chapeaux","Магазин шляп","Şapka mağazası","Sklep z kapeluszami","Negozio cappelli","Магазин капелюхів"]],["Hold 1",["Segurar 1","Mantener 1","1 halten","Maintenir 1","Удерживать 1","1'i basılı tut","Przytrzymaj 1","Tieni premuto 1","Утримувати 1"]],["Hold 2",["Segurar 2","Mantener 2","2 halten","Maintenir 2","Удерживать 2","2'yi basılı tut","Przytrzymaj 2","Tieni premuto 2","Утримувати 2"]],["Unassigned",["Não atribuído","Sin asignar","Nicht belegt","Non attribué","Не назначено","Atanmamış","Nieprzypisane","Non assegnato","Не призначено"]],["D-pad up",["Direcional cima","Cruceta arriba","Steuerkreuz hoch","Croix haut","Крестовина вверх","Yön tuşu yukarı","Krzyżak góra","Croce su","Хрестовина вгору"]],["D-pad down",["Direcional baixo","Cruceta abajo","Steuerkreuz runter","Croix bas","Крестовина вниз","Yön tuşu aşağı","Krzyżak dół","Croce giù","Хрестовина вниз"]],["D-pad left",["Direcional esquerda","Cruceta izquierda","Steuerkreuz links","Croix gauche","Крестовина влево","Yön tuşu sol","Krzyżak lewo","Croce sinistra","Хрестовина ліворуч"]],["D-pad right",["Direcional direita","Cruceta derecha","Steuerkreuz rechts","Croix droite","Крестовина вправо","Yön tuşu sağ","Krzyżak prawo","Croce destra","Хрестовина праворуч"]],["Attack",["Atacar","Atacar","Angriff","Attaquer","Атаковать","Saldır","Atakuj","Attacca","Атакувати"]],["Eat Food",["Comer","Comer","Essen","Manger","Есть","Yemek ye","Jedz","Mangia","Їсти"]],["Place Spike",["Colocar espinho","Colocar pincho","Stachel platzieren","Poser une pointe","Поставить шип","Diken yerleştir","Postaw kolec","Posiziona spuntone","Поставити шип"]],["Place Trap",["Colocar armadilha","Colocar trampa","Falle platzieren","Poser un piège","Поставить ловушку","Tuzak yerleştir","Postaw pułapkę","Posiziona trappola","Поставити пастку"]],["Change",["Alterar","Cambiar","Ändern","Modifier","Изменить","Değiştir","Zmień","Cambia","Змінити"]],["Unassign",["Desatribuir","Desasignar","Belegung lösen","Désattribuer","Отменить назначение","Atamayı kaldır","Usuń przypisanie","Rimuovi assegnazione","Скасувати призначення"]],["Button",["Botão","Botón","Taste","Bouton","Кнопка","Düğme","Przycisk","Pulsante","Кнопка"]],["Press a controller button to detect it.",["Pressione um botão do controle para detectá-lo.","Pulsa un botón del mando para detectarlo.","Drücke eine Controller-Taste zur Erkennung.","Appuyez sur un bouton pour détecter la manette.","Нажмите кнопку геймпада для обнаружения.","Kumandayı algılamak için bir düğmeye basın.","Naciśnij przycisk, aby wykryć kontroler.","Premi un pulsante per rilevare il controller.","Натисніть кнопку геймпада для виявлення."]],["Mapping cancelled.",["Mapeamento cancelado.","Asignación cancelada.","Belegung abgebrochen.","Attribution annulée.","Назначение отменено.","Atama iptal edildi.","Mapowanie anulowane.","Assegnazione annullata.","Призначення скасовано."]],["Gamepad API unavailable in this browser.",["API de controle indisponível neste navegador.","API de mando no disponible en este navegador.","Controller-API in diesem Browser nicht verfügbar.","API manette indisponible dans ce navigateur.","API геймпада недоступен в этом браузере.","Bu tarayıcıda kumanda API'si yok.","API kontrolera niedostępne w tej przeglądarce.","API controller non disponibile in questo browser.","API геймпада недоступний у цьому браузері."]],["Default buttons restored: LB = Spike, RB = Trap.",["Botões padrão restaurados: LB = espinho, RB = armadilha.","Botones predeterminados restaurados: LB = pincho, RB = trampa.","Standardtasten wiederhergestellt: LB = Stachel, RB = Falle.","Boutons par défaut rétablis : LB = pointe, RB = piège.","Кнопки восстановлены: LB = шип, RB = ловушка.","Varsayılan düğmeler: LB = diken, RB = tuzak.","Przywrócono przyciski: LB = kolec, RB = pułapka.","Pulsanti ripristinati: LB = spuntone, RB = trappola.","Кнопки відновлено: LB = шип, RB = пастка."]],["Update NEXUS",["Atualizar NEXUS","Actualizar NEXUS","NEXUS aktualisieren","Mettre à jour NEXUS","Обновить NEXUS","NEXUS'u güncelle","Aktualizuj NEXUS","Aggiorna NEXUS","Оновити NEXUS"]],["NEXUS update available",["Atualização NEXUS disponível","Actualización NEXUS disponible","NEXUS-Update verfügbar","Mise à jour NEXUS disponible","Доступно обновление NEXUS","NEXUS güncellemesi var","Dostępna aktualizacja NEXUS","Aggiornamento NEXUS disponibile","Доступне оновлення NEXUS"]],["Later",["Mais tarde","Más tarde","Später","Plus tard","Позже","Sonra","Później","Più tardi","Пізніше"]],["Reload game",["Recarregar jogo","Recargar juego","Spiel neu laden","Recharger le jeu","Перезагрузить игру","Oyunu yeniden yükle","Przeładuj grę","Ricarica gioco","Перезавантажити гру"]],["Finish NEXUS update",["Concluir atualização NEXUS","Finalizar actualización NEXUS","NEXUS-Update abschließen","Terminer la mise à jour NEXUS","Завершить обновление NEXUS","NEXUS güncellemesini tamamla","Zakończ aktualizację NEXUS","Completa aggiornamento NEXUS","Завершити оновлення NEXUS"]],["Open installer again",["Abrir instalador novamente","Abrir instalador otra vez","Installer erneut öffnen","Rouvrir l'installateur","Открыть установщик снова","Yükleyiciyi yeniden aç","Otwórz instalator ponownie","Riapri installer","Відкрити інсталятор знову"]],["Untranslated text stays in English. Settings values are unchanged.",["Textos ainda sem tradução ficam em inglês. Os valores das configurações não mudam.","Los textos sin traducir quedan en inglés. Los valores de los ajustes no cambian.","Nicht übersetzte Texte bleiben Englisch. Einstellungswerte bleiben unverändert.","Les textes non traduits restent en anglais. Les valeurs des paramètres restent inchangées.","Непереведённые тексты остаются на английском. Значения настроек не меняются.","Çevrilmeyen metinler İngilizce kalır. Ayar değerleri değişmez.","Nieprzetłumaczone teksty pozostają po angielsku. Wartości ustawień nie zmieniają się.","I testi non tradotti restano in inglese. I valori delle impostazioni non cambiano.","Неперекладені тексти залишаються англійською. Значення налаштувань не змінюються."]],["Resets all keybinds",["Redefine todos os atalhos","Restablece todos los atajos","Setzt alle Tastenbelegungen zurück","Réinitialise tous les raccourcis","Сбрасывает все клавиши","Tüm tuş atamalarını sıfırlar","Resetuje wszystkie skróty","Ripristina tutti i tasti","Скидає всі клавіші"]],["Spike key",["Tecla de espinho","Tecla de pincho","Stachel-Taste","Touche de pointe","Клавиша шипа","Diken tuşu","Klawisz kolca","Tasto spuntone","Клавіша шипа"]],["Food Key",["Tecla de comida","Tecla de comida","Nahrungstaste","Touche de nourriture","Клавиша еды","Yiyecek tuşu","Klawisz jedzenia","Tasto cibo","Клавіша їжі"]],["Trap/Boost/Heal Pad/Turret Key",["Tecla de armadilha/impulso/cura/torreta","Tecla de trampa/impulso/curación/torreta","Falle/Schub/Heilfeld/Geschütz-Taste","Touche piège/boost/soin/tourelle","Клавиша ловушки/ускорения/лечения/турели","Tuzak/hız/iyileştirme/taret tuşu","Klawisz pułapki/przyspieszenia/leczenia/wieżyczki","Tasto trappola/boost/cura/torretta","Клавіша пастки/прискорення/лікування/турелі"]],["Windmill Key",["Tecla de moinho","Tecla de molino","Windmühlen-Taste","Touche moulin","Клавиша мельницы","Yel değirmeni tuşu","Klawisz wiatraka","Tasto mulino","Клавіша млина"]],["Platform/Roof Key",["Tecla de plataforma/telhado","Tecla de plataforma/techo","Plattform/Dach-Taste","Touche plateforme/toit","Клавиша платформы/крыши","Platform/çatı tuşu","Klawisz platformy/dachu","Tasto piattaforma/tetto","Клавіша платформи/даху"]],["Bed Key",["Tecla de cama","Tecla de cama","Bett-Taste","Touche lit","Клавиша кровати","Yatak tuşu","Klawisz łóżka","Tasto letto","Клавіша ліжка"]],["Hat Store Key",["Tecla da loja de chapéus","Tecla de tienda de sombreros","Hutladen-Taste","Touche boutique de chapeaux","Клавиша магазина шляп","Şapka mağazası tuşu","Klawisz sklepu z kapeluszami","Tasto negozio cappelli","Клавіша магазину капелюхів"]],["Clan Menu Key",["Tecla do menu de clãs","Tecla del menú de clanes","Clanmenü-Taste","Touche menu des clans","Клавиша меню кланов","Klan menüsü tuşu","Klawisz menu klanów","Tasto menu clan","Клавіша меню кланів"]],["Pack Builder Key",["Tecla do editor de pacotes","Tecla del editor de paquetes","Paketeditor-Taste","Touche éditeur de packs","Клавиша редактора пакетов","Paket düzenleyici tuşu","Klawisz edytora pakietów","Tasto editor pacchetti","Клавіша редактора пакетів"]],["Holds spike when pressed",["Seleciona o espinho ao pressionar","Selecciona el pincho al pulsar","Wählt beim Drücken den Stachel","Sélectionne la pointe à la pression","Выбирает шип при нажатии","Basınca dikeni seçer","Wybiera kolec po naciśnięciu","Seleziona lo spuntone alla pressione","Обирає шип при натисканні"]],["Holds food when pressed",["Seleciona a comida ao pressionar","Selecciona comida al pulsar","Wählt beim Drücken Nahrung","Sélectionne la nourriture à la pression","Выбирает еду при нажатии","Basınca yiyeceği seçer","Wybiera jedzenie po naciśnięciu","Seleziona il cibo alla pressione","Обирає їжу при натисканні"]],["Holds trap/boost/heal pad/turret when pressed",["Seleciona armadilha/impulso/cura/torreta ao pressionar","Selecciona trampa/impulso/curación/torreta al pulsar","Wählt beim Drücken Falle/Schub/Heilfeld/Geschütz","Sélectionne piège/boost/soin/tourelle à la pression","Выбирает ловушку/ускорение/лечение/турель при нажатии","Basınca tuzak/hız/iyileştirme/taret seçer","Wybiera pułapkę/przyspieszenie/leczenie/wieżyczkę po naciśnięciu","Seleziona trappola/boost/cura/torretta alla pressione","Обирає пастку/прискорення/лікування/турель при натисканні"]],["Holds windmill when pressed",["Seleciona o moinho ao pressionar","Selecciona el molino al pulsar","Wählt beim Drücken die Windmühle","Sélectionne le moulin à la pression","Выбирает мельницу при нажатии","Basınca yel değirmenini seçer","Wybiera wiatrak po naciśnięciu","Seleziona il mulino alla pressione","Обирає млин при натисканні"]],["Holds platform/roof when pressed",["Seleciona plataforma/telhado ao pressionar","Selecciona plataforma/techo al pulsar","Wählt beim Drücken Plattform/Dach","Sélectionne plateforme/toit à la pression","Выбирает платформу/крышу при нажатии","Basınca platform/çatı seçer","Wybiera platformę/dach po naciśnięciu","Seleziona piattaforma/tetto alla pressione","Обирає платформу/дах при натисканні"]],["Holds bed when pressed",["Seleciona a cama ao pressionar","Selecciona la cama al pulsar","Wählt beim Drücken das Bett","Sélectionne le lit à la pression","Выбирает кровать при нажатии","Basınca yatağı seçer","Wybiera łóżko po naciśnięciu","Seleziona il letto alla pressione","Обирає ліжко при натисканні"]],["Opens hat store when pressed",["Abre a loja de chapéus ao pressionar","Abre la tienda de sombreros al pulsar","Öffnet beim Drücken den Hutladen","Ouvre la boutique de chapeaux à la pression","Открывает магазин шляп при нажатии","Basınca şapka mağazasını açar","Otwiera sklep z kapeluszami po naciśnięciu","Apre il negozio cappelli alla pressione","Відкриває магазин капелюхів при натисканні"]],["Opens clan menu when pressed",["Abre o menu de clãs ao pressionar","Abre el menú de clanes al pulsar","Öffnet beim Drücken das Clanmenü","Ouvre le menu des clans à la pression","Открывает меню кланов при нажатии","Basınca klan menüsünü açar","Otwiera menu klanów po naciśnięciu","Apre il menu clan alla pressione","Відкриває меню кланів при натисканні"]],["Opens the Pack Builder while in-game",["Abre o editor de pacotes durante o jogo","Abre el editor de paquetes durante la partida","Öffnet den Paketeditor im Spiel","Ouvre l'éditeur de packs en jeu","Открывает редактор пакетов во время игры","Oyun sırasında paket düzenleyiciyi açar","Otwiera edytor pakietów podczas gry","Apre l'editor pacchetti durante il gioco","Відкриває редактор пакетів під час гри"]],["Slash",["Barra","Barra","Schrägstrich","Barre oblique","Косая черта","Eğik çizgi","Ukośnik","Barra","Коса риска"]],["Enter message...",["Digite uma mensagem...","Escribe un mensaje...","Nachricht eingeben...","Écrire un message...","Введите сообщение...","Mesaj yaz...","Wpisz wiadomość...","Scrivi un messaggio...","Введіть повідомлення..."]],["Clans",["Clãs","Clanes","Clans","Clans","Кланы","Klanlar","Klany","Clan","Клани"]],["Enter clan name...",["Digite o nome do clã...","Introduce el nombre del clan...","Clannamen eingeben...","Saisir le nom du clan...","Введите название клана...","Klan adını gir...","Wpisz nazwę klanu...","Inserisci il nome del clan...","Введіть назву клану..."]],["Create",["Criar","Crear","Erstellen","Créer","Создать","Oluştur","Utwórz","Crea","Створити"]],["Join",["Entrar","Unirse","Beitreten","Rejoindre","Вступить","Katıl","Dołącz","Unisciti","Приєднатися"]],["Leave",["Sair","Salir","Verlassen","Quitter","Покинуть","Ayrıl","Opuść","Esci","Вийти"]],["Accept",["Aceitar","Aceptar","Annehmen","Accepter","Принять","Kabul et","Akceptuj","Accetta","Прийняти"]],["Reject",["Recusar","Rechazar","Ablehnen","Refuser","Отклонить","Reddet","Odrzuć","Rifiuta","Відхилити"]],["Kick",["Expulsar","Expulsar","Entfernen","Expulser","Исключить","At","Wyrzuć","Espelli","Виключити"]],["Invite",["Convidar","Invitar","Einladen","Inviter","Пригласить","Davet et","Zaproś","Invita","Запросити"]],["Wood Wall",["Muro de madeira","Muro de madera","Holzwand","Mur en bois","Деревянная стена","Ahşap duvar","Drewniana ściana","Muro di legno","Дерев'яна стіна"]],["A sturdy wall",["Um muro resistente","Un muro resistente","Eine stabile Wand","Un mur solide","Прочная стена","Sağlam bir duvar","Solidna ściana","Un muro robusto","Міцна стіна"]],["Stone Wall",["Muro de pedra","Muro de piedra","Steinwand","Mur en pierre","Каменная стена","Taş duvar","Kamienna ściana","Muro di pietra","Кам'яна стіна"]],["Spike",["Espinho","Pincho","Stachel","Pointe","Шип","Diken","Kolec","Spuntone","Шип"]],["Spikes",["Espinhos","Pinchos","Stacheln","Pointes","Шипы","Dikenler","Kolce","Spuntoni","Шипи"]],["Wood Spike",["Espinho de madeira","Pincho de madera","Holzstachel","Pointe en bois","Деревянный шип","Ahşap diken","Drewniany kolec","Spuntone di legno","Дерев'яний шип"]],["Stone Spike",["Espinho de pedra","Pincho de piedra","Steinstachel","Pointe en pierre","Каменный шип","Taş diken","Kamienny kolec","Spuntone di pietra","Кам'яний шип"]],["Trap",["Armadilha","Trampa","Falle","Piège","Ловушка","Tuzak","Pułapka","Trappola","Пастка"]],["Boost Pad",["Plataforma de impulso","Plataforma de impulso","Schubfeld","Plateforme de boost","Площадка ускорения","Hız pedi","Pole przyspieszenia","Piattaforma boost","Платформа прискорення"]],["Heal Pad",["Plataforma de cura","Plataforma de curación","Heilfeld","Plateforme de soin","Площадка лечения","İyileştirme pedi","Pole leczenia","Piattaforma cura","Платформа лікування"]],["Turret",["Torreta","Torreta","Geschütz","Tourelle","Турель","Taret","Wieżyczka","Torretta","Турель"]],["Windmill",["Moinho","Molino","Windmühle","Moulin","Мельница","Yel değirmeni","Wiatrak","Mulino","Млин"]],["PowerMill",["Moinho potente","Molino potente","Kraftmühle","Moulin puissant","Мощная мельница","Güçlü değirmen","Mocny wiatrak","Mulino potente","Потужний млин"]],["Platform",["Plataforma","Plataforma","Plattform","Plateforme","Платформа","Platform","Platforma","Piattaforma","Платформа"]],["Roof",["Telhado","Techo","Dach","Toit","Крыша","Çatı","Dach","Tetto","Дах"]],["Bed",["Cama","Cama","Bett","Lit","Кровать","Yatak","Łóżko","Letto","Ліжко"]],["Food",["Comida","Comida","Nahrung","Nourriture","Еда","Yiyecek","Jedzenie","Cibo","Їжа"]],["Cookie",["Biscoito","Galleta","Keks","Biscuit","Печенье","Kurabiye","Ciastko","Biscotto","Печиво"]],["Apple",["Maçã","Manzana","Apfel","Pomme","Яблоко","Elma","Jabłko","Mela","Яблуко"]],["Sword",["Espada","Espada","Schwert","Épée","Меч","Kılıç","Miecz","Spada","Меч"]],["Hammer",["Martelo","Martillo","Hammer","Marteau","Молот","Çekiç","Młot","Martello","Молот"]],["Axe",["Machado","Hacha","Axt","Hache","Топор","Balta","Topór","Ascia","Сокира"]],["Spear",["Lança","Lanza","Speer","Lance","Копьё","Mızrak","Włócznia","Lancia","Спис"]],["Katana",["Katana","Katana","Katana","Katana","Катана","Katana","Katana","Katana","Катана"]],["Naginata",["Naginata","Naginata","Naginata","Naginata","Нагината","Naginata","Naginata","Naginata","Нагіната"]],["Great Sword",["Espadão","Gran espada","Großschwert","Grande épée","Большой меч","Büyük kılıç","Wielki miecz","Spadone","Великий меч"]],["Great Axe",["Machado grande","Gran hacha","Große Axt","Grande hache","Большой топор","Büyük balta","Wielki topór","Grande ascia","Велика сокира"]],["Bow",["Arco","Arco","Bogen","Arc","Лук","Yay","Łuk","Arco","Лук"]],["Crossbow",["Besta","Ballesta","Armbrust","Arbalète","Арбалет","Arbalet","Kusza","Balestra","Арбалет"]],["Shield",["Escudo","Escudo","Schild","Bouclier","Щит","Kalkan","Tarcza","Scudo","Щит"]],["Wood",["Madeira","Madera","Holz","Bois","Дерево","Odun","Drewno","Legno","Деревина"]],["Stone",["Pedra","Piedra","Stein","Pierre","Камень","Taş","Kamień","Pietra","Камінь"]],["Gold",["Ouro","Oro","Gold","Or","Золото","Altın","Złoto","Oro","Золото"]],["Diamond",["Diamante","Diamante","Diamant","Diamant","Алмаз","Elmas","Diament","Diamante","Діамант"]],["Ruby",["Rubi","Rubí","Rubin","Rubis","Рубин","Yakut","Rubin","Rubino","Рубін"]],["Age",["Idade","Edad","Alter","Âge","Возраст","Çağ","Wiek","Età","Вік"]],["Choose item",["Escolha um item","Elige un objeto","Gegenstand wählen","Choisir un objet","Выберите предмет","Eşya seç","Wybierz przedmiot","Scegli oggetto","Оберіть предмет"]],["Damage",["Dano","Daño","Schaden","Dégâts","Урон","Hasar","Obrażenia","Danno","Шкода"]],["Health",["Vida","Salud","Leben","Santé","Здоровье","Sağlık","Zdrowie","Salute","Здоров'я"]],["Speed",["Velocidade","Velocidad","Geschwindigkeit","Vitesse","Скорость","Hız","Prędkość","Velocità","Швидкість"]],["Range",["Alcance","Alcance","Reichweite","Portée","Дальность","Menzil","Zasięg","Portata","Дальність"]],["Transparent shop",["Loja transparente","Tienda transparente","Transparenter Laden","Boutique transparente","Прозрачный магазин","Şeffaf mağaza","Przezroczysty sklep","Negozio trasparente","Прозорий магазин"]]]);
    for(const [key,translations] of [
        ['NEXUS Shop',['Loja NEXUS','Tienda NEXUS','NEXUS-Shop','Boutique NEXUS','Магазин NEXUS','NEXUS Mağazası','Sklep NEXUS','Negozio NEXUS','Крамниця NEXUS']],
        ['Hats',['Chapéus','Sombreros','Hüte','Chapeaux','Шляпы','Şapkalar','Kapelusze','Cappelli','Капелюхи']],
        ['Accessories',['Acessórios','Accesorios','Accessoires','Accessoires','Аксессуары','Aksesuarlar','Akcesoria','Accessori','Аксесуари']],
        ['Back items',['Costas','Espalda','Rücken','Dos','На спину','Sırt','Plecy','Schiena','На спину']],
        ['Equip',['Equipar','Equipar','Anlegen','Équiper','Надеть','Kuşan','Załóż','Equipaggia','Одягти']],
        ['Unequip',['Desequipar','Quitar','Ablegen','Retirer','Снять','Çıkar','Zdejmij','Rimuovi','Зняти']],
        ['Unavailable',['Indisponível','No disponible','Nicht verfügbar','Indisponible','Недоступно','Kullanılamıyor','Niedostępne','Non disponibile','Недоступно']],
        ['No results',['Nenhum resultado','Sin resultados','Keine Treffer','Aucun résultat','Нет результатов','Sonuç yok','Brak wyników','Nessun risultato','Немає результатів']],
        ['Visual only. No purchases or stat changes. Remove the hat to restore your usual skins.',['Só muda o visual, sem compras nem bônus. Desequipe o chapéu para voltar às suas skins.','Solo apariencia, sin compras ni ventajas. Quita el sombrero para volver a tus aspectos.','Rein optisch, ohne Kauf oder Boni. Hut ablegen, um die eigenen Skins zu sehen.','Apparence uniquement, sans achat ni bonus. Retirez le chapeau pour rétablir vos skins.','Только внешний вид, без покупок и бонусов. Снимите шляпу, чтобы вернуть свои скины.','Yalnızca görünüm, satın alma veya bonus yok. Eski görünümler için şapkayı çıkar.','Tylko wygląd, bez zakupów i premii. Zdejmij kapelusz, by przywrócić skórki.','Solo estetica, senza acquisti o bonus. Togli il cappello per ripristinare le skin.','Лише вигляд, без покупок і бонусів. Зніміть капелюх, щоб повернути свої скіни.']],
        ['Only you can see this. Enable NEXUS Peers to share.',['Só você vê. Ative NEXUS Peers para compartilhar.','Solo tú lo ves. Activa NEXUS Peers para compartir.','Nur für dich sichtbar. Zum Teilen NEXUS Peers aktivieren.','Visible pour vous seul. Activez NEXUS Peers pour partager.','Видно только вам. Включите NEXUS Peers для показа другим.','Yalnızca sen görürsün. Paylaşmak için NEXUS Peers aç.','Tylko dla ciebie. Włącz NEXUS Peers, aby udostępnić.','Visibile solo a te. Attiva NEXUS Peers per condividere.','Видно лише вам. Увімкніть NEXUS Peers для показу іншим.']],
        ['Visible to updated NEXUS peers in this room.',['Visível para quem usa o NEXUS atualizado nesta sala com Peers ativo.','Visible para usuarios de NEXUS Peers actualizados en esta sala.','Für aktuelle NEXUS Peers in diesem Raum sichtbar.','Visible par les utilisateurs NEXUS Peers à jour de ce salon.','Видно игрокам с обновлённым NEXUS Peers в этой комнате.','Bu odadaki güncel NEXUS Peers kullanıcıları görebilir.','Widoczne dla osób z aktualnym NEXUS Peers w pokoju.','Visibile a chi usa NEXUS Peers aggiornato nella stanza.','Видно гравцям з оновленим NEXUS Peers у цій кімнаті.']],
        ['Waiting for a match and relay connection.',['Aguardando partida e conexão com o servidor do NEXUS.','Esperando partida y conexión.','Warte auf Spiel und Verbindung.','En attente de partie et de connexion.','Ожидание игры и подключения.','Oyun ve bağlantı bekleniyor.','Oczekiwanie na grę i połączenie.','In attesa di partita e connessione.','Очікування гри та з’єднання.']],
        ['Waiting for account verification.',['Aguardando verificação da conta.','Verificando cuenta.','Kontoprüfung läuft.','Vérification du compte.','Проверка аккаунта.','Hesap denetleniyor.','Weryfikacja konta.','Verifica account in corso.','Перевірка облікового запису.']],
        ['Waiting for cosmetic support on the relay.',['Aguardando suporte a cosméticos no servidor.','Esperando soporte de cosméticos.','Warte auf kosmetische Unterstützung.','En attente de prise en charge des cosmétiques.','Ожидание поддержки косметики.','Kozmetik desteği bekleniyor.','Oczekiwanie na obsługę kosmetyków.','In attesa del supporto per i cosmetici.','Очікування підтримки косметики.']],
        ['Sharing paused.',['Compartilhamento pausado.','Uso compartido en pausa.','Freigabe pausiert.','Partage en pause.','Обмен приостановлен.','Paylaşım duraklatıldı.','Udostępnianie wstrzymane.','Condivisione sospesa.','Обмін призупинено.']]
    ])NX_HUD_TRANSLATIONS.set(key,translations);
    const nxLangUpperKeys=new Map([...NX_HUD_TRANSLATIONS.keys()].map(k=>[k.toUpperCase(),k]));
    const nxLangLowerKeys=new Map([...NX_HUD_TRANSLATIONS.keys()].map(k=>[k.toLowerCase(),k]));
    const nxLangOriginalText=new WeakMap(),nxLangOriginalAttrs=new WeakMap();
    let nxLangObserver=null,nxLangRoots=[],nxLangSettingsRoots=[];
    function nxHudLanguage(value=cfg.hudLanguage){
        if(Object.prototype.hasOwnProperty.call(NX_HUD_LANGUAGES,value))return value;
        return Object.prototype.hasOwnProperty.call(NX_HUD_LANGUAGES,cfg.nexusWelcomeLanguage)?cfg.nexusWelcomeLanguage:'en';
    }
    function nxHudAdoptWelcomeLanguage(value){
        // A first-run global language is only a default; the welcome picker can override it.
        if(!nxGlobalHudLanguageDefault&&Object.prototype.hasOwnProperty.call(NX_HUD_LANGUAGES,cfg.hudLanguage))return;
        nxGlobalHudLanguageDefault=false;
        cfg.hudLanguage=nxHudLanguage(value);
        nxLangRefresh();
    }
    function nxLangText(raw,lang=nxHudLanguage()){
        if(typeof raw!=='string'||lang==='en')return raw;
        const idx=NX_HUD_LANGUAGE_ORDER.indexOf(lang);if(idx<0)return raw;
        const m=raw.match(/^(\s*)(.*?)(\s*)$/s);if(!m)return raw;
        const [,lead,body,tail]=m;
        const normalized=body.replace(/\s+/g,' ');
        const direct=NX_HUD_TRANSLATIONS.get(normalized)?.[idx]||NX_HUD_TRANSLATIONS.get(nxLangLowerKeys.get(normalized.toLowerCase()))?.[idx]||
            NX_HUD_TRANSLATIONS.get(normalized.replace(/\.$/,''))?.[idx]||
            NX_HUD_TRANSLATIONS.get(normalized+'.')?.[idx];
        if(direct)return lead+(body===body.toUpperCase()?direct.toUpperCase():direct)+tail;
        if(body===body.toUpperCase()){
            const key=nxLangUpperKeys.get(normalized);
            if(key)return lead+NX_HUD_TRANSLATIONS.get(key)[idx].toUpperCase()+tail;
        }
        const counter=body.match(/^(.+?)\s+(\d+\s*\/\s*\d+)$/);
        if(counter){const tr=NX_HUD_TRANSLATIONS.get(nxLangLowerKeys.get(counter[1].toLowerCase()))?.[idx];if(tr)return lead+tr+' '+counter[2]+tail;}
        const action=body.match(/^(Change|Unassign) (.+)$/);
        if(action&&NX_HUD_TRANSLATIONS.has(action[2]))return lead+NX_HUD_TRANSLATIONS.get(action[1])[idx]+' '+NX_HUD_TRANSLATIONS.get(action[2])[idx]+tail;
        const button=body.match(/^Button (\d+)$/);
        if(button)return lead+NX_HUD_TRANSLATIONS.get('Button')[idx]+' '+button[1]+tail;
        const heading=body.match(/^([▾▸] )(.+?)( \(\d+\))?$/);
        if(heading){const tr=NX_HUD_TRANSLATIONS.get(heading[2])?.[idx];if(tr)return lead+heading[1]+tr+(heading[3]||'')+tail;}
        const selected=body.match(/^Selected: (.+)$/);
        if(selected)return lead+NX_HUD_TRANSLATIONS.get('Selected')[idx]+': '+selected[1]+tail;
        return raw;
    }
    function nxLangAllowed(el){
        if(!el||!nxLangRoots.some(root=>root===el||root.contains(el)))return false;
        // Never translate user data, native control values or private logic.
        return !el.closest('[data-aio-group="Secret"],script,style,[contenteditable="true"],#nx-gamepad-raw,#nx-gamepad-visual,.aio-community-tile > span,.aio-skin-card > span');
    }
    function nxLangOriginal(node){
        const old=nxLangOriginalText.get(node);
        return old&&node.data===old.shown?old.raw:node.data;
    }
    function nxLangSourceText(el){
        return [...el.childNodes].map(n=>n.nodeType===3?nxLangOriginal(n):n.nodeType===1?nxLangSourceText(n):'').join('');
    }
    function nxLangTranslateNode(node){
        if(node.nodeType!==3||!nxLangAllowed(node.parentElement))return;
        const parent=node.parentElement;
        // A native option without an explicit value derives its value from
        // text. Preserve it rather than changing native game settings.
        if(parent.closest('input,textarea,option:not([value]),#chat-wrapper,#clan_menu_content'))return;
        const old=nxLangOriginalText.get(node),raw=nxLangOriginal(node);
        const shown=nxLangText(raw);
        if(raw!==shown||old)nxLangOriginalText.set(node,{raw,shown});
        if(node.data!==shown)node.data=shown;
    }
    function nxLangTranslateAttrs(el){
        if(!nxLangAllowed(el))return;
        let record=nxLangOriginalAttrs.get(el);
        for(const key of ['title','aria-label','placeholder']){
            const value=el.getAttribute(key);if(value===null)continue;
            const old=record?.[key],raw=old&&value===old.shown?old.raw:value,shown=nxLangText(raw);
            if(raw!==shown||old){record??={};record[key]={raw,shown};nxLangOriginalAttrs.set(el,record);}
            if(value!==shown)el.setAttribute(key,shown);
        }
    }
    function nxLangWalk(node){
        if(node.nodeType===3){nxLangTranslateNode(node);return;}
        if(node.nodeType!==1||!nxLangAllowed(node))return;
        nxLangTranslateAttrs(node);
        for(const child of node.childNodes)nxLangWalk(child);
    }
    function nxLangRefresh(){
        const lang=nxHudLanguage();
        for(const root of nxLangRoots){root.lang=lang;nxLangWalk(root);}
        const picker=get('nx-hud-language');if(picker&&picker.value!==lang)picker.value=lang;
    }
    const NX_GAME_LANG_ROOTS=['chat-wrapper','clan-menu','tooltip','ui-tooltip','item-tooltip','upgrade-tooltip','item-info','pop-pack-builder','pop-death','pop-confirmation','pop-disconnected','pop-kick','pop-error','pop-progress-loss'];
    function nxLanguageAttach(...roots){
        if(roots.length)nxLangSettingsRoots=roots.filter(Boolean);
        const candidates=[...nxLangSettingsRoots.filter(el=>el.isConnected!==false),...NX_GAME_LANG_ROOTS.map(get).filter(Boolean)];
        const next=[...new Set(candidates)].filter(el=>!candidates.some(other=>other!==el&&other.contains(el)));
        const changed=next.length!==nxLangRoots.length||next.some((root,i)=>root!==nxLangRoots[i]);
        if(changed){
            nxLangObserver?.disconnect();nxLangRoots=next;
            nxLangObserver=new MutationObserver(records=>{
                for(const r of records){
                    if(r.type==='characterData')nxLangTranslateNode(r.target);
                    else if(r.type==='attributes')nxLangTranslateAttrs(r.target);
                    else for(const node of r.addedNodes)nxLangWalk(node);
                }
            });
            for(const root of nxLangRoots)nxLangObserver.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','placeholder']});
        }
        if(changed||roots.length)nxLangRefresh();
    }
    function nxLanguagePanel(){
        const section=document.createElement('section');section.dataset.aioGroup='NEXUS Language';
        const title=document.createElement('h3');title.className='aio-skin-heading';title.textContent='Language';
        const card=document.createElement('div');card.className='aio-appearance-card';
        const row=document.createElement('label');row.className='aio-row';row.textContent='HUD language';
        const select=document.createElement('select');select.id='nx-hud-language';select.className='aio-bind';select.style.cssText='min-height:44px;max-width:65%;background:#293e4d;color:#e3e9ec';
        for(const [code,name] of Object.entries(NX_HUD_LANGUAGES)){
            const option=document.createElement('option');option.value=code;option.lang=code;option.textContent=name;select.append(option);
        }
        select.value=nxHudLanguage();
        select.addEventListener('change',()=>{nxGlobalHudLanguageDefault=false;cfg.hudLanguage=nxHudLanguage(select.value);save();nxLangRefresh();nxNoticeRender();});
        const help=document.createElement('p');help.textContent='Choose the language of the NEXUS menu. Changes apply immediately.';
        const note=document.createElement('p');note.className='aio-hat-selected';note.textContent='Untranslated text stays in English. Settings values are unchanged.';
        row.append(select);card.append(row,help,note);section.append(title,card);return section;
    }

    // Hide the native header only when replaced by the NEXUS settings bar.
    function nxSettingsNativeHeader(panel,content){
        const popup=get('pop-ui');
        const candidates=new Set([...panel.children,...content.children,...(popup?.children||[])]);
        for(const el of candidates){
            if(el===panel||el===content||['aio-slate-top','aio-slate-nav','aio-options'].includes(el.id))continue;
            if(!el.matches('.pop-top,.pop-title,.pop-header,.settings-title,.settings-header,#settings-title,#pop-settings-title')||el.querySelector('input,select,textarea,[data-aio-group]'))continue;
            const own=panel.contains(el);
            const title=el.matches('.pop-title,.settings-title,#settings-title,#pop-settings-title')?el:el.querySelector('.pop-title,.menu-title,.settings-title,h1,h2,h3');
            const raw=nxLangSourceText(title||el).trim().replace(/\s*[×✕✖]\s*$/,'').trim().toLowerCase();
            const settings=raw==='settings'||NX_HUD_TRANSLATIONS.get('Settings').some(t=>t.toLowerCase()===raw);
            if(own&&(el.matches('.pop-top,.pop-header,.settings-header')||settings)||!own&&settings)el.classList.add('nx-native-settings-header');
        }
        if(!get('nx-native-settings-header-style')){
            const style=document.createElement('style');style.id='nx-native-settings-header-style';
            style.textContent='#pop-settings.aio-slate-panel .nx-native-settings-header{display:none!important} #pop-ui:has(#pop-settings.aio-slate-panel:not([hidden]):not([style*="display: none"]):not([style*="display:none"])) > .nx-native-settings-header{display:none!important}';
            (document.head||document.documentElement).append(style);
        }
    }
    function setupSlate(panel, content) {
        panel.classList.add('aio-slate-panel');
        content.classList.add('aio-slate-content');
        nxSettingsDesign(panel);
        let top=get('aio-slate-top'), nav=get('aio-slate-nav');
        if (!top) {
            top=document.createElement('div'); top.id='aio-slate-top';
            top.innerHTML='<strong>NEXUS</strong><button type="button" aria-label="Close settings">×</button>';
            top.querySelector('button').addEventListener('click',toggleSettings);
            content.prepend(top);
        }
        if (!nav) {
            nav=document.createElement('nav'); nav.id='aio-slate-nav'; nav.setAttribute('aria-label','Categories');
            top.after(nav);
        }
        nxSettingsNativeHeader(panel,content);
        const groups=[...content.children].filter(el=>el!==top && el!==nav && el.id!=='aio-options'&&!el.classList.contains('nx-native-settings-header'));
        const tabs=new Map([['language','Language'],['automation','Automation'],['appearance','Game HUD'],['hats','Hat skins'],['shop','NEXUS Shop'],['binds','Keybinds'],['gamepad','Gamepad'],['sounds','Sounds'],['rank','Rank'],['skid','Skid']]);
        for (const group of groups) {
            const name=group.dataset.aioGroup;
            group.dataset.slateTab=name?'native:'+name:'native:other';
            tabs.set(group.dataset.slateTab,name==='Language'?'Game language':name?(labels[name]||name):'Game');
        }
        const root=get('aio-options');
        if (root) {
            root.dataset.slateTab='custom';
            let secret=root.querySelector('[data-aio-group="Secret"]');
            tabs.set('secret','Secret');
            if(secretAuthorized){
                if(!secret){
                    secret=document.createElement('section');secret.dataset.aioGroup='Secret';
                    const p=document.createElement('p');p.textContent='Creator access verified.';
                    const b=document.createElement('button');b.type='button';b.textContent='Lock Secret';b.className='aio-bind';b.addEventListener('click',secretLogout);
                    const status=document.createElement('p');status.id='nx-creator-module-status';status.textContent=secretModuleStatus;
                    const retry=document.createElement('button');retry.type='button';retry.className='aio-bind';retry.textContent='Update Secret';retry.title='Update all encrypted Secret features without reloading';retry.addEventListener('click',()=>void secretLoadModule(true));
                    secret.append(p,b,status,retry,createSecretMillCard(),nxHudCard(true),nxNoticeCard());root.append(secret);
                    secretMountModule(secret);syncUI();
                }
            }else if(secret)secret.remove();
        }
        if (!tabs.has(cfg.slateTab)||(cfg.slateTab==='secret'&&!secretAuthorized)) cfg.slateTab='automation';
        const signature=JSON.stringify([...tabs]);
        if (nav.dataset.signature!==signature) {
            nav.dataset.signature=signature; nav.replaceChildren();
            for (const [id,label] of tabs) {
                const b=document.createElement('button'); b.type='button'; b.dataset.slateTarget=id; b.textContent=label;
                b.addEventListener('click',()=>{if(id==='secret'){secretOpen();return;}cfg.slateTab=id;save();setupSlate(panel,content);const root=get('aio-options');if(root)root.scrollTop=0;});
                nav.append(b);
            }
        }
        for (const group of groups) group.classList.toggle('aio-slate-hidden',group.dataset.slateTab!==cfg.slateTab);
        if (root) {
            root.classList.toggle('aio-slate-hidden',!['language','automation','appearance','hats','shop','binds','gamepad','sounds','rank','skid','secret'].includes(cfg.slateTab));
            const groupName={language:'NEXUS Language',automation:'Automation',appearance:'Game HUD',hats:'Hat skins',shop:'NEXUS Shop',binds:'Custom keybinds',gamepad:'Gamepad',sounds:'Sounds',rank:'Rank',skid:'Skid',secret:'Secret'}[cfg.slateTab];
            for (const group of root.children) group.classList.toggle('aio-slate-hidden',group.dataset.aioGroup!==groupName);
            if(cfg.slateTab==='shop')get('nx-shop')?.openShop();
        }
        for (const b of nav.children) {
            const active=b.dataset.slateTarget===cfg.slateTab;
            b.classList.toggle('aio-active',active); b.setAttribute('aria-pressed',String(active));
        }
        nxLanguageAttach(root,nav,top,...groups);
    }
    function setup() {
        const panel=get('pop-settings'); if (!panel) return;
        const content=panel.querySelector('#settingsContentContainer,.pop-settings-content') || panel;
        if (!get('aio-style')) {
            const style=document.createElement('style'); style.id='aio-style'; style.textContent=`
            #pop-settings.aio-slate-panel{--sl-bg:#29333b;--sl-fg:#e3e9ec;--sl-accent:#92b5c7;--sl-line:#47545d;background:var(--sl-bg)!important;color:var(--sl-fg)!important;border:1px solid var(--sl-line)!important;border-radius:5px!important;box-shadow:none!important;text-shadow:none!important;font-family:system-ui,Arial,sans-serif!important;max-width:96vw;box-sizing:border-box}
            #pop-settings .aio-slate-content,#pop-settings.aio-slate-content{position:relative!important;display:block!important;box-sizing:border-box;width:min(600px,94vw);max-width:100%;min-height:290px;padding:58px 18px 18px 150px!important;background:var(--sl-bg)!important;color:var(--sl-fg)!important;overflow:auto;max-height:80vh;font:13px/1.45 system-ui,Arial,sans-serif!important;text-align:left!important}
            #pop-settings #aio-slate-top{position:absolute;top:15px;left:18px;right:18px;display:flex;align-items:center;justify-content:space-between;font-size:16px;letter-spacing:.3px}
            #pop-settings #aio-slate-top button{border:0;background:transparent;color:var(--sl-fg);font:22px/1 system-ui;cursor:pointer;padding:2px 6px}
            #pop-settings #aio-slate-nav{position:absolute;top:58px;left:18px;width:116px;display:flex;flex-direction:column;gap:4px;padding-right:10px;border-right:1px solid var(--sl-line)}
            #pop-settings #aio-slate-nav button{background:transparent;border:0;color:var(--sl-fg);font:12px/1.4 system-ui;text-align:left;padding:7px 8px;border-radius:3px;cursor:pointer;white-space:normal}
            #pop-settings #aio-slate-nav button.aio-active{background:var(--sl-line);color:var(--sl-fg);font-weight:600}
            #pop-settings .aio-heading{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;background:transparent;color:var(--sl-fg);border:0;border-top:1px solid var(--sl-line);border-radius:0;padding:9px 0;font:600 13px/1.4 system-ui;cursor:pointer;margin:0;text-shadow:none}
            #pop-settings [data-aio-group].aio-collapsed > :not(.aio-heading),#pop-settings .aio-original-heading,#pop-settings .aio-slate-hidden{display:none!important}
            #pop-settings #aio-options{color:inherit;margin:0;display:block;width:100%}
            #pop-settings #aio-options section{margin:0 0 10px;padding:0;background:transparent}
            #pop-settings .aio-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 3px;font:12px/1.4 system-ui;text-shadow:none}
            #pop-settings .aio-bind{font:12px system-ui;background:transparent;color:var(--sl-fg);border:1px solid var(--sl-line);border-radius:3px;padding:4px 10px;cursor:pointer;min-width:36px}
            #pop-settings #aio-status{font:11px/1.4 system-ui;color:var(--sl-accent);padding:3px 3px 9px}
            #pop-settings #aio-options input[type=checkbox]{appearance:none!important;display:block;width:30px;height:16px;min-width:30px;border:1px solid var(--sl-line);border-radius:10px;position:relative;background:var(--sl-line);margin:0;cursor:pointer}
            #pop-settings #aio-options input[type=checkbox]:after{content:'';position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:var(--sl-fg)}
            #pop-settings #aio-options input[type=checkbox]:checked{background:var(--sl-accent);border-color:var(--sl-accent)}
            #pop-settings #aio-options input[type=checkbox]:checked:after{left:16px;background:var(--sl-bg)}
            #pop-settings select,#pop-settings input[type=range]{accent-color:var(--sl-accent)}

            #pop-settings.aio-slate-panel{border-radius:12px!important;box-shadow:0 12px 32px #0004!important}
            #pop-settings #aio-slate-nav button{border-radius:6px;padding:8px 9px}
            #pop-settings #aio-slate-nav button.aio-active{background:#40545c;color:#e8eef0;box-shadow:inset 2px 0 #92b5c7}
            #pop-settings .aio-skin-heading{font:650 17px/1.3 system-ui;color:#e8eef0;margin:0 0 12px;text-shadow:none}
            #nx-shop .aio-skin-tabs input{flex:1 1 124px;min-width:0;width:100%;max-width:100%}
            #nx-shop .nx-shop-preview{display:flex;align-items:center;gap:14px;position:sticky;top:0;z-index:2;box-shadow:0 6px 12px #0e192630}
            #nx-shop canvas{flex:none;width:clamp(72px,22%,128px);height:auto;aspect-ratio:1;border-radius:10px;background:radial-gradient(circle,#4a7380,#243d50)}
            #nx-shop .nx-shop-info{min-width:0;display:grid;gap:6px;overflow-wrap:anywhere}
            #nx-shop .nx-shop-buttons{display:flex;gap:6px;flex-wrap:wrap}
            #nx-shop button{cursor:pointer}
            #nx-shop button:disabled{opacity:.55;cursor:default}
            #nx-shop .nx-shop-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,112px),1fr));gap:9px;margin:12px 0}
            #nx-shop .nx-shop-grid button{position:relative;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px;box-sizing:border-box;min-width:0;min-height:120px;padding:8px 4px;background:#223442;color:#edf3f7;border:1px solid #405769;border-radius:12px;font:600 13px/1.3 system-ui;overflow-wrap:anywhere;white-space:normal}
            #nx-shop .nx-shop-grid button[aria-pressed=true]{border-color:#83c9e6;box-shadow:inset 0 0 0 1px #83c9e6;background:#28485c}
            #nx-shop .nx-shop-grid button.nx-equipped:before{content:"✓";position:absolute;top:4px;right:6px;font-size:17px;color:#88e6bd}
            #nx-shop .nx-shop-grid small{color:#b8cbd7}
            #nx-shop .nx-shop-grid img{width:68px;height:68px;object-fit:contain;transform:rotate(90deg)}
            #nx-shop .nx-shop-info strong{font:650 16px/1.3 system-ui;text-shadow:none}
            #nx-shop .nx-shop-grid button{scroll-margin-top:170px}
            @media(max-height:520px){
                #nx-shop .nx-shop-preview{gap:9px}
                #nx-shop canvas{width:64px}
                #nx-shop .nx-shop-info{flex:1;display:flex;align-items:center;justify-content:space-between}
                #nx-shop .nx-shop-info span{display:none}
                #nx-shop .nx-shop-buttons{flex-wrap:nowrap}
                #nx-shop .nx-shop-grid button{scroll-margin-top:95px}
            }
            @media(max-height:320px),(max-width:620px) and (max-height:520px){
                #nx-shop .nx-shop-preview{position:static}
                #nx-shop .nx-shop-info{display:grid}
                #nx-shop .nx-shop-buttons{flex-wrap:wrap}
                #nx-shop .nx-shop-grid button{scroll-margin-top:0}
            }
            #pop-settings .aio-skin-tabs{display:flex;gap:6px;border-bottom:1px solid #47545d;margin-bottom:10px;padding-bottom:7px}
            #pop-settings .aio-skin-tab{font:600 12px/1.3 system-ui;background:#40545c;color:#e8eef0;border:1px solid #92b5c7;border-radius:6px;padding:6px 12px;cursor:pointer;text-shadow:none}
            #pop-settings .aio-skin-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:10px 0;max-height:min(320px,40vh);overflow-y:auto;overflow-x:hidden;padding:3px;scrollbar-color:#92b5c7 #303c44;align-content:start}
            #pop-settings .aio-skin-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:100px;padding:7px 3px;background:#303c44;border:1px solid #47545d;border-radius:8px;cursor:pointer;color:#e8eef0;font:600 11px/1.3 system-ui;text-align:center;text-shadow:none}
            #pop-settings .aio-skin-tile{position:relative;min-width:0;display:flex}
            #pop-settings .aio-community-store[hidden],#pop-settings .aio-community-editor[hidden],#pop-settings #aio-hat-skins [hidden]{display:none!important}
            #pop-settings .aio-community-category{margin:8px 0}
            #pop-settings .aio-community-category-toggle{width:100%;text-align:left}
            #pop-settings .aio-community-category .aio-skin-grid{max-height:none;overflow:visible;margin:5px 0 10px}
            #pop-settings .aio-community-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0}
            #pop-settings .aio-community-input{min-width:0;max-width:100%;padding:5px;background:#303c44;color:#e8eef0;border:1px solid #71838e;border-radius:4px}
            #pop-settings .aio-community-editor{display:grid;gap:7px;padding:8px;background:#303c44;border:1px solid #47545d;border-radius:6px}
            #pop-settings .aio-community-preview{width:128px;height:128px;justify-self:center;border:1px solid #71838e;border-radius:6px}
            #pop-settings .aio-community-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
            #pop-settings .aio-community-slider{display:flex;flex-direction:column;min-width:0;font:11px system-ui;color:#e8eef0}
            #pop-settings .aio-community-slider input{width:100%;min-width:0}
            #pop-settings .aio-community-tile{display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;padding:5px;background:#303c44;border:1px solid #47545d;border-radius:6px;font:11px system-ui;color:#e8eef0;min-width:0;overflow-wrap:anywhere;text-align:center}
            #pop-settings .aio-community-tile img{width:58px;height:58px;object-fit:contain}
            #pop-settings .aio-community-remove{left:3px;right:auto}
            #pop-settings .aio-skin-tile>.aio-skin-card{width:100%;padding-top:17px}
            #pop-settings .aio-skin-copy{position:absolute;top:3px;right:3px;width:19px;height:19px;min-width:0;min-height:0;padding:0;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:#46555f;color:#e8eef0;border:1px solid #71838e;border-radius:3px;cursor:pointer;font:700 12px/1 system-ui;text-shadow:none;z-index:1}
            #pop-settings .aio-skin-copy:hover,#pop-settings .aio-skin-copy:focus-visible{background:#627983;border-color:#b4d7e5}
            #pop-settings .aio-skin-actions{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:3px;padding:3px 0}
            #pop-settings .aio-skin-actions :is(.aio-skin-copy,.nx-skin-star){position:static;width:23px;height:23px;min-width:0;min-height:0;padding:0;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}
            #pop-settings .nx-others-skin[aria-pressed=true]{background:#92b5c7;color:#263740;border-color:#d5eaf1}
            #pop-settings .aio-skin-tile>.aio-skin-card{padding-top:6px}
            #pop-settings .aio-skin-card img{width:58px;height:58px;object-fit:contain;pointer-events:none}
            #pop-settings .aio-skin-card:hover,#pop-settings .aio-skin-card:focus-visible{border-color:#b4d7e5;background:#384952}
            #pop-settings .aio-skin-card.aio-skin-active{border-color:#92b5c7;box-shadow:inset 0 0 0 1px #92b5c7;background:#40545c}
            #pop-settings .aio-hat-selected{font:600 11px/1.4 system-ui;color:#b4d7e5;margin:6px 0;text-shadow:none}
            @media(max-width:480px){#pop-settings .aio-skin-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#pop-settings .aio-skin-card img{width:52px;height:52px}}
            #pop-settings .aio-appearance-section > .aio-heading{border-top:0;font-size:17px;padding:2px 0 12px;letter-spacing:.1px}
            #pop-settings .aio-appearance-card{background:#303c44;border:1px solid #47545d;border-radius:9px;padding:11px 12px 3px;margin:0 0 10px}
            #pop-settings .aio-appearance-title{font:650 13px/1.35 system-ui;color:#e8eef0}
            #pop-settings .aio-appearance-desc{font:11px/1.4 system-ui;color:#aab8bf;margin:3px 0 8px}
            #pop-settings .aio-appearance-row{padding:9px 0;border-top:1px solid #45535b;gap:10px;cursor:pointer}
            #pop-settings .aio-appearance-copy{min-width:0;display:flex;flex-direction:column;gap:3px}
            #pop-settings .aio-appearance-copy strong{font:550 12px/1.35 system-ui;color:#e3e9ec}
            #pop-settings .aio-appearance-copy small{font:11px/1.3 system-ui;color:#aab8bf}
            #pop-settings .aio-appearance-row:has(input:checked) .aio-appearance-copy strong{color:#d5eaf1}
            #pop-settings .aio-toggle-wrap{display:flex;align-items:center;gap:6px;flex-shrink:0}
            #pop-settings #aio-options input[type=checkbox]{width:34px;height:20px;min-width:34px;border-radius:12px;box-sizing:border-box;background:#46535c;border-color:#596a73}
            #pop-settings #aio-options input[type=checkbox]:after{top:3px;left:3px;width:12px;height:12px;background:#aab8bf}
            #pop-settings #aio-options input[type=checkbox]:checked{background:#92b5c7;border-color:#92b5c7}
            #pop-settings #aio-options input[type=checkbox]:checked:after{left:17px;background:#29333b}
            #pop-settings #aio-options input[type=checkbox]:focus-visible{outline:2px solid #e8eef0;outline-offset:3px}
            #pop-settings .aio-switch-state{display:inline-flex;justify-content:center;align-items:center;min-width:29px;font:650 9px/1.3 system-ui;letter-spacing:.5px;color:#aab8bf}
            #pop-settings .aio-switch-state::before{content:'OFF'}
            #pop-settings input:checked + .aio-switch-state{color:#b4d7e5}
            #pop-settings input:checked + .aio-switch-state::before{content:'ON'}
            #pop-settings .aio-appearance-disabled .aio-appearance-row{opacity:.48;cursor:default}
            #pop-settings .aio-appearance-disabled input{cursor:not-allowed!important}
            #pop-settings .aio-appearance-note{font:11px/1.45 system-ui;color:#aab8bf;margin:8px 2px 12px}
            #pop-settings .aio-appearance-diagnostic{padding:9px 2px;border-top:1px solid #47545d;font-size:11px;color:#aab8bf}
            #pop-settings .aio-appearance-diagnostic button{border-radius:6px;background:#35424a}
            @media(max-width:480px){#pop-settings .aio-appearance-card{padding:8px 7px 2px}#pop-settings .aio-appearance-copy small{display:none}#pop-settings .aio-toggle-wrap{gap:3px}#pop-settings .aio-switch-state{min-width:22px;font-size:8px}}
            @media(max-width:480px){#pop-settings .aio-slate-content,#pop-settings.aio-slate-content{padding-left:112px!important}#pop-settings #aio-slate-nav{width:85px;left:12px;padding-right:5px}}
            `; (document.head||document.documentElement).append(style);
        }
        setupCategories(content);
        if (!get('aio-options')) {
            const root=document.createElement('div'); root.id='aio-options';
            root.append(nxLanguagePanel());
            const automation=document.createElement('section');
            automation.innerHTML='<label class="aio-row">Server switching lock <input id="aio-server-lock" type="checkbox"></label><label class="aio-row">Live server list <input id="aio-live-servers-toggle" type="checkbox"></label><div class="aio-appearance-card"><div class="aio-appearance-title">Startup server</div><label class="aio-row">Auto-select busiest server <input id="aio-prefer-frankfurt" type="checkbox"></label><label class="aio-row" style="flex-wrap:wrap">Game mode <select class="aio-bind" id="aio-preferred-mode" style="min-height:44px;max-width:100%;background:#293e4d;color:#e3e9ec"><option value="sandbox">Sandbox</option><option value="classic">Classic</option><option value="event">Event</option></select></label><label class="aio-row" style="flex-wrap:wrap">Region <select class="aio-bind" id="aio-preferred-region" style="min-height:44px;max-width:100%;background:#293e4d;color:#e3e9ec"><option value="EU">Europe (EU)</option><option value="USA">USA</option><option value="AS">Asia</option><option value="any">Any region</option></select></label><p style="font:12px/1.4 system-ui;color:#aab8bf;margin:5px 0 9px">Applies on next page load. Manual choices and PLAY take priority.</p></div>';
            root.append(automation); collapseGroup(automation,'Automation');
            automation.querySelector('#aio-prefer-frankfurt').addEventListener('change',e=>{cfg.preferFrankfurt=e.target.checked;preferredManual=true;save();syncUI();});
            for(const [id,key,allowed] of [['aio-preferred-mode','preferredServerMode',['sandbox','classic','event']],['aio-preferred-region','preferredServerRegion',['EU','USA','AS','any']]])automation.querySelector('#'+id).addEventListener('change',e=>{if(!allowed.includes(e.target.value))return;cfg[key]=e.target.value;preferredManual=true;save();syncUI();});
            automation.querySelector('#aio-live-servers-toggle').addEventListener('change',e=>{cfg.liveServers=e.target.checked;save();renderServerList();refreshServerDirectory();syncUI();});
            automation.querySelector('#aio-server-lock').addEventListener('change',e=>{setServerLock(e.target.checked);});
            const upgrades=document.createElement('div');upgrades.className='aio-appearance-card';
            upgrades.innerHTML='<div class="aio-appearance-title">Remember upgrades</div><div class="aio-appearance-desc">Automatically select saved upgrades. Manual choices are unaffected.</div><label class="aio-row">Remember upgrades + auto respawn <input id="nx-upgrade-enable" type="checkbox"></label><label class="aio-row">Show floating Remember button <input id="nx-upgrade-show-hud" type="checkbox"></label><label class="aio-row" style="flex-wrap:wrap">Selection delay <output id="nx-upgrade-delay-value"></output><input id="nx-upgrade-delay" type="range" min="0" max="5000" step="100" style="width:100%;min-width:0"></label><label class="aio-row">Only select when no players are nearby <input id="nx-upgrade-only-clear" type="checkbox"></label><div id="nx-upgrade-status" style="font:11px system-ui;color:#92b5c7"></div>';
            automation.append(upgrades);
            upgrades.querySelector('#nx-upgrade-enable').addEventListener('change',e=>{cfg.rememberUpgrades=e.target.checked;save();upgradeHudTick();upgradeReplay();syncUI();});
            upgrades.querySelector('#nx-upgrade-show-hud').addEventListener('change',e=>{cfg.showUpgradeHudButton=e.target.checked;save();upgradeHudTick();syncUI();});
            upgrades.querySelector('#nx-upgrade-delay').addEventListener('input',e=>{cfg.upgradeDelayMs=upgradeDelayMs(Number(e.target.value));save();upgradeReplay();syncUI();});
            upgrades.querySelector('#nx-upgrade-only-clear').addEventListener('change',e=>{cfg.upgradeOnlyClear=e.target.checked;save();upgradeReplay();syncUI();});
            const autoHats=document.createElement('div');autoHats.className='aio-appearance-card';
            autoHats.innerHTML='<div class="aio-appearance-title">Hat purchases</div><div class="aio-appearance-desc">Sandbox only. Buy missing hats automatically, retry unconfirmed purchases with backoff and check ownership after reconnecting. Purchases reduce your score.</div><label class="aio-row">Auto buy all hats (Sandbox) <input id="aio-auto-hat-buy" type="checkbox"></label><div id="aio-auto-hat-status" style="font:11px system-ui;color:#92b5c7">Disabled</div>';
            automation.append(autoHats);
            autoHats.querySelector('#aio-auto-hat-buy').checked=!!cfg.autoBuyHats;
            autoHats.querySelector('#aio-auto-hat-buy').addEventListener('change',e=>{cfg.autoBuyHats=e.target.checked;if(cfg.autoBuyHats)retryMissingHats();save();queueMicrotask(autoBuyHatTick);});
            const peers=document.createElement('div');peers.className='aio-appearance-card';
            peers.innerHTML='<div class="aio-appearance-title">NEXUS peers</div><div class="aio-appearance-desc">See other NEXUS players on your server and share your position and hat skin with them.</div><label class="aio-row">Share position and sync skins <input type="checkbox" id="aio-nexus-peers"></label><label class="aio-row" title="Also hides your yellow arrow from other NEXUS players. Position sharing pauses on older relays.">Show yellow arrows <input type="checkbox" id="aio-peer-arrows"></label><label class="aio-row">Show blue arrows <input id="aio-player-arrow-toggle" type="checkbox"></label><label class="aio-row">Share while tab is in background <input type="checkbox" id="aio-peer-background"></label><div id="aio-peer-status" style="font:11px system-ui;color:#92b5c7">Disabled</div><div id="aio-peer-detail" style="font:10px/1.5 system-ui;color:#aab8bf;overflow-wrap:anywhere"></div>';
            automation.append(peers);

            peers.querySelector('#aio-nexus-peers').addEventListener('change',e=>{cfg.nexusPeers=e.target.checked;cfg.nexusPublicConsent=e.target.checked;cfg.nexusDefaultOffered=true;save();disconnectPeers();if(e.target.checked)directoryNext=0;peerTick();syncUI();});
            peers.querySelector('#aio-peer-arrows').addEventListener('change',e=>setPeerYellowArrows(e.target.checked));
            peers.querySelector('#aio-player-arrow-toggle').addEventListener('change',e=>{cfg.showPlayerArrow=e.target.checked;save();renderPlayerArrow();syncUI();});
            peers.querySelector('#aio-peer-background').addEventListener('change',e=>{cfg.nexusBackground=e.target.checked;save();peerTick();syncUI();});
            const appearance=document.createElement('section');
            appearance.className='aio-appearance-section';
            appearance.innerHTML="<div class=\"aio-appearance-card\"><div class=\"aio-appearance-title\">Theme</div><div class=\"aio-appearance-desc\">Choose where the Slate style is applied.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Main menu theme</strong><small>Slate styling for the home screen.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-home-theme-toggle\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>In-game theme</strong><small>Slate styling for the game HUD and menus.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-game-theme-toggle\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><div class=\"aio-appearance-card\"><div class=\"aio-appearance-title\">Clean menu</div><div class=\"aio-appearance-desc\">Keep the Game page minimal. Other pages retain their native content.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Clean main menu</strong><small>Hide promotions and visual clutter on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-clean-menu\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><div class=\"aio-appearance-card\" data-clean-dependent=\"true\"><div class=\"aio-appearance-title\">Navigation</div><div class=\"aio-appearance-desc\">Use the top navigation to open other pages. Select Game to return to the clean menu.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Show top navigation</strong><small>Profile, Shop, Game, Skins, Ranking and Quests when available.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-top-navigation\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Game logo</strong><small>Show the original logo on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-show-logo\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Account and extras</strong><small>Show account details and extra shortcuts on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-show-extras\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><p class=\"aio-appearance-note\">Changes are saved automatically. Turn off Clean main menu to restore the native layout.</p>";
            const diagnosticRow=document.createElement('div');diagnosticRow.className='aio-row aio-appearance-diagnostic';
            const diagnosticBtn=document.createElement('button');diagnosticBtn.type='button';diagnosticBtn.className='aio-bind';diagnosticBtn.textContent='Copy HUD diagnostics';
            diagnosticBtn.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(hudDiagnostics());diagnosticBtn.textContent='Copied';}catch{const area=document.createElement('textarea');area.value=hudDiagnostics();area.readOnly=true;area.style.cssText='width:100%;height:130px;';diagnosticRow.after(area);area.select();}});
            diagnosticRow.append(document.createTextNode('Troubleshooting'),diagnosticBtn);appearance.append(diagnosticRow);
            root.append(appearance); collapseGroup(appearance,'Game HUD');
            for(const [id,field] of [["aio-home-theme-toggle","homeTheme"],["aio-game-theme-toggle","gameTheme"],["aio-clean-menu","cleanMenu"],["aio-top-navigation","topNavigation"],["aio-show-logo","showLogo"],["aio-show-extras","showExtras"]]){
                appearance.querySelector('#'+id).addEventListener('change',e=>{cfg[field]=e.target.checked;save();setupGameTheme();setupHomeTheme();syncServerLock();renderServerList();syncUI();});
            }
            root.append(createHatSkinSection(),nxShopPanel());
            const binds=document.createElement('section'); root.append(binds);
            for (const [field,label] of Object.entries(bindings)) {
                const row=document.createElement('div'); row.className='aio-row'; row.append(document.createTextNode(label));
                const btn=document.createElement('button');btn.type='button';btn.className='aio-bind';btn.dataset.aioBind=field;
                btn.addEventListener('click',()=>{capture=field;stop();syncUI();});row.append(btn);binds.append(row);
            }
            collapseGroup(binds,'Custom keybinds'); root.append(nxPadPanel(),nxSoundsPanel(),nxRankPanel(),nxSkidPanel()); content.append(root); nxCompactSettings(root);syncUI();
        }
        setupSlate(panel,content); restoreNative();
    }
    // Compact optional help; the full privacy disclosure stays visible.
    let nxHelpToast=null,nxHelpToastTimer=0;
    function nxCompactHelp(el,description){
        if(!el||!description||el.dataset.nxHelp)return;
        el.dataset.nxHelp='1';el.title=description;
        // No extra icons or visible buttons. Desktop uses native hover;
        // a stationary long press on the text reveals the same help on touch.
        let timer=0,point=null,suppressUntil=0;
        const cancel=()=>{clearTimeout(timer);timer=0;point=null;};
        el.addEventListener('pointerdown',e=>{
            cancel();if(e.pointerType!=='touch'||e.target.closest('button,input,select,textarea,a'))return;
            point={x:e.clientX,y:e.clientY};
            timer=setTimeout(()=>{
                timer=0;suppressUntil=performance.now()+1200;
                if(!nxHelpToast?.isConnected){
                    nxHelpToast=document.createElement('div');nxHelpToast.className='nx-help-toast';nxHelpToast.setAttribute('role','status');
                    document.body.append(nxHelpToast);
                }
                nxHelpToast.textContent=nxLangText(description);nxHelpToast.hidden=false;
                clearTimeout(nxHelpToastTimer);nxHelpToastTimer=setTimeout(()=>{if(nxHelpToast)nxHelpToast.hidden=true;},4500);
            },550);
        },{passive:true});
        el.addEventListener('pointermove',e=>{if(point&&Math.hypot(e.clientX-point.x,e.clientY-point.y)>10)cancel();},{passive:true});
        for(const type of ['pointerup','pointercancel','pointerleave'])el.addEventListener(type,cancel,{passive:true});
        el.addEventListener('click',e=>{if(performance.now()<suppressUntil&&!e.target.closest('button,input,select,textarea,a')){e.preventDefault();e.stopPropagation();suppressUntil=0;}},true);
        el.addEventListener('contextmenu',e=>{if(performance.now()<suppressUntil||timer){e.preventDefault();}},false);
    }
    function nxCompactSettings(root){
        if(!root||root.dataset.nxCompact)return;
        root.dataset.nxCompact='1';
        const css=document.createElement('style');css.id='nx-compact-settings';
        css.textContent="\n#aio-options .aio-appearance-copy small,#aio-options .aio-switch-state{display:none!important}\n.nx-help-toast{position:fixed;z-index:2147483647;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:min(86vw,560px);box-sizing:border-box;padding:12px 16px;background:#1b2a36;color:#edf3f7;border:1px solid #5387a3;border-radius:10px;font:500 15px/1.45 system-ui;pointer-events:none;overflow-wrap:anywhere}\n.nx-help-toast[hidden]{display:none!important}\nhtml #pop-settings#pop-settings .nx-skin-sources{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 6px;padding:4px;background:#1b2a36;border:1px solid #344b5c;border-radius:10px;width:fit-content;max-width:100%;box-sizing:border-box}\nhtml #pop-settings#pop-settings .nx-skin-sources[hidden]{display:none!important}\nhtml #pop-settings#pop-settings .nx-skin-sources .aio-skin-tab{min-width:64px;background:transparent!important;border-color:transparent!important}\nhtml #pop-settings#pop-settings .nx-skin-sources .aio-skin-tab[aria-pressed=true]{background:#315c73!important;border-color:#83c9e6!important}\nhtml #pop-settings#pop-settings .aio-skin-tile:has(.nx-skin-actions){flex-direction:column;gap:5px}\nhtml #pop-settings#pop-settings .aio-skin-tile:has(.nx-skin-actions)>.aio-skin-card{padding:10px 8px!important;flex:1}\nhtml #pop-settings#pop-settings .nx-skin-actions{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;max-width:100%}\nhtml #pop-settings#pop-settings .nx-skin-actions .aio-skin-copy{position:static!important;inset:auto!important;margin:0!important}\nhtml #pop-settings#pop-settings .nx-skin-star{display:flex;align-items:center;justify-content:center;width:36px;height:36px;min-width:36px;min-height:36px;padding:0!important;box-sizing:border-box;border:1px solid #496171;border-radius:8px;background:#293e4d;color:#b8cbd7;font:700 22px/1 system-ui;cursor:pointer;touch-action:manipulation}\nhtml #pop-settings#pop-settings .nx-skin-star[aria-pressed=true]{color:#ffd27a;border-color:#b08d54;background:#3c3830}\nhtml #pop-settings#pop-settings .aio-community-tile>.nx-skin-star{align-self:flex-end}\nhtml #pop-settings#pop-settings.nx-settings-compact .nx-skin-star{width:44px;height:44px;min-width:44px;min-height:44px}\n";
        (document.head||document.documentElement).append(css);
        for(const desc of root.querySelectorAll('.aio-appearance-desc')){
            const text=desc.textContent.trim(),card=desc.closest('.aio-appearance-card'),title=card?.querySelector('.aio-appearance-title');
            if(!title)continue;
            if(card.querySelector('#aio-nexus-peers'))continue;
            nxCompactHelp(title,text);desc.remove();
        }
        for(const small of root.querySelectorAll('.aio-appearance-copy small')){
            const parent=small.parentElement,description=small.textContent.trim();small.remove();nxCompactHelp(parent,description);
        }
        for(const [id,description] of [
            ['aio-power','Automatically places PowerMills while moving.'],
            ['aio-pause-players','Pause automatic placement near other players.'],
            ['aio-server-lock','Prevents accidental server or mode changes. Unlock from the server list.'],
            ['aio-live-servers-toggle','Show available servers with player counts.'],
            ['aio-prefer-frankfurt','Select the busiest server in your preferred mode and region on startup only.']
        ]){
            const row=root.querySelector('#'+id)?.closest('label');if(row)nxCompactHelp(row,description);
        }
        const note=root.querySelector('.aio-appearance-note');
        if(note){const card=note.previousElementSibling,title=card?.querySelector('.aio-appearance-title');if(title)title.title=note.textContent.trim();note.remove();}
    }


    const nxPeerWelcomeLanguages={
  "en": [
    "English",
    "Language",
    "Play together",
    "OK turns on yellow arrows and shares your game position and cosmetics in the server’s public room, even in the background. Turn off anytime in Automation."
  ],
  "pt": [
    "Português",
    "Idioma",
    "Jogue junto",
    "OK ativa as setas amarelas e compartilha sua posição no jogo e cosméticos na sala pública do servidor, mesmo em segundo plano. Desative em Automation."
  ],
  "de": [
    "Deutsch",
    "Sprache",
    "Zusammen spielen",
    "OK aktiviert gelbe Pfeile und teilt deine Spielposition und deine Kosmetik im öffentlichen Serverraum, auch im Hintergrund. Unter Automation deaktivierbar."
  ],
  "es": [
    "Español",
    "Idioma",
    "Juega en equipo",
    "OK activa las flechas amarillas y comparte tu posición en el juego y tus cosméticos en la sala pública del servidor, incluso en segundo plano. Desactívalo en Automation."
  ],
  "fr": [
    "Français",
    "Langue",
    "Jouez ensemble",
    "OK active les flèches jaunes et partage votre position en jeu et vos cosmétiques dans le salon public du serveur, même en arrière-plan. Désactivez dans Automation."
  ],
  "ru": [
    "Русский",
    "Язык",
    "Играйте вместе",
    "OK включает жёлтые стрелки и обмен позицией в игре и косметикой в публичной комнате сервера, даже в фоне. Отключить можно в Automation."
  ],
  "tr": [
    "Türkçe",
    "Dil",
    "Birlikte oyna",
    "OK sarı okları açar ve oyun konumunu, kozmetiklerini sunucunun herkese açık odasında arka planda da paylaşır. Automation bölümünden kapatabilirsin."
  ],
  "pl": [
    "Polski",
    "Język",
    "Graj razem",
    "OK włącza żółte strzałki i udostępnia pozycję w grze oraz kosmetyki w publicznym pokoju serwera, także w tle. Wyłącz w Automation."
  ],
  "it": [
    "Italiano",
    "Lingua",
    "Gioca insieme",
    "OK attiva le frecce gialle e condivide la posizione in gioco e i cosmetici nella stanza pubblica del server, anche in background. Disattiva in Automation."
  ],
  "uk": [
    "Українська",
    "Мова",
    "Грайте разом",
    "OK вмикає жовті стрілки та обмін позицією в грі й косметикою в публічній кімнаті сервера, навіть у фоні. Вимкнути можна в Automation."
  ]
};
    function nxPeerWelcomeLanguage(preferred,languages){
        if(Object.prototype.hasOwnProperty.call(nxPeerWelcomeLanguages,preferred))return preferred;
        for(const tag of languages||[]){
            const code=String(tag).toLowerCase().split(/[-_]/)[0];
            if(Object.prototype.hasOwnProperty.call(nxPeerWelcomeLanguages,code))return code;
        }
        return 'en';
    }
    function nxPeerWelcomeChoice(language,accepted){
        const enabled=accepted===true;
        return {nexusDefaultOffered:true,nexusWelcomeLanguage:nxPeerWelcomeLanguage(language,[]),nexusPeers:enabled,nexusPublicConsent:enabled,nexusBackground:enabled};
    }
    function nxPeerWelcome(){
        if(cfg.nexusDefaultOffered||!document.body||get('nx-peer-welcome'))return;
        const d=document.createElement('dialog');d.id='nx-peer-welcome';d.setAttribute('aria-labelledby','nx-peer-welcome-title');d.setAttribute('aria-describedby','nx-peer-welcome-copy');
        const style=document.createElement('style');style.textContent='#nx-peer-welcome{box-sizing:border-box;width:min(410px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto;margin:auto;padding:20px;border:1px solid #536e80;border-radius:14px;background:#1f303d;color:#eef4f7;font:15px/1.5 system-ui,sans-serif;box-shadow:0 12px 40px #0006;text-align:left}#nx-peer-welcome::backdrop{background:#0007}#nx-peer-welcome h2{font-size:21px;margin:12px 0 6px}#nx-peer-welcome p{margin:8px 0 16px}#nx-peer-welcome label{display:flex;align-items:center;gap:8px}#nx-peer-welcome select,#nx-peer-welcome button{min-height:44px;border:1px solid #658091;border-radius:8px;background:#2c4354;color:#eef4f7;font:inherit;padding:8px 12px;box-sizing:border-box;cursor:pointer}#nx-peer-welcome button{display:block;width:100%;margin-top:12px}#nx-peer-welcome .nx-welcome-language{justify-content:space-between;font-size:13px}#nx-peer-welcome .nx-welcome-language select{max-width:65%}';
        const langRow=document.createElement('label');langRow.className='nx-welcome-language';const langText=document.createElement('span'),select=document.createElement('select');
        for(const [code,t] of Object.entries(nxPeerWelcomeLanguages)){const o=document.createElement('option');o.value=code;o.textContent=t[0];o.lang=code;select.append(o);}
        langRow.append(langText,select);
        const title=document.createElement('h2');title.id='nx-peer-welcome-title';const body=document.createElement('p');body.id='nx-peer-welcome-copy';
        const ok=document.createElement('button');ok.type='button';ok.textContent='OK';d.append(style,langRow,title,body,ok);
        select.value=nxPeerWelcomeLanguage(cfg.hudLanguage||cfg.nexusWelcomeLanguage,navigator.languages||[navigator.language]);
        const paint=()=>{const lang=nxPeerWelcomeLanguage(select.value,[]),t=nxPeerWelcomeLanguages[lang];d.lang=lang;[langText.textContent,title.textContent,body.textContent]=t.slice(1);};
        select.addEventListener('change',paint);paint();
        let finished=false;
        const finish=accepted=>{
            if(finished)return;finished=true;
            if(!cfg.nexusDefaultOffered)Object.assign(cfg,nxPeerWelcomeChoice(select.value,accepted));
            else cfg.nexusWelcomeLanguage=nxPeerWelcomeLanguage(select.value,[]);
            nxHudAdoptWelcomeLanguage(cfg.nexusWelcomeLanguage);
            save();
            if(d.open&&typeof d.close==='function')d.close();d.remove();
            disconnectPeers();if(cfg.nexusPeers&&cfg.nexusPublicConsent)directoryNext=0;peerTick();syncUI();
        };
        ok.onclick=()=>finish(true);
        d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
        d.addEventListener('close',()=>finish(false));
        d.addEventListener('keydown',e=>e.stopPropagation());
        d.addEventListener('keyup',e=>e.stopPropagation());
        document.body.append(d);
        try{d.showModal();}catch{d.setAttribute('open','');d.style.position='fixed';d.style.inset='0';d.style.zIndex='2147483647';}
        ok.focus();
    }
    function initialize() {
        nxPeerWelcome();
        setupGameTheme();
        setupHatShop();
        observeWinterHatUi();
        setup();nxLanguageAttach();
        const panel=get('pop-settings');
        // A catalog search, live status or translated label can change dozens
        // of nodes at once. Only native structural changes need a menu rebuild.
        if (panel) new MutationObserver(records=>{
            if(records.some(r=>!r.target.closest?.('#aio-options,#aio-slate-nav,#aio-slate-top')))setup();
        }).observe(panel,{childList:true,subtree:true});
        else {
            const observer=new MutationObserver(()=>{if(get('pop-settings')){observer.disconnect();initialize();}});
            observer.observe(document.documentElement,{childList:true,subtree:true});
        }
    }
/* NEXUS 3.9.78 -> 3.9.79.1 mobile preview. Inject inside the original IIFE. */
function nxMobileIsTouch(){
    return !!(window.matchMedia('(pointer: coarse)').matches ||
        (navigator.maxTouchPoints>0 && window.matchMedia('(hover: none)').matches));
}
function nxMobileDownloadPng(image,label){
    return (async()=>{
        const src=image.currentSrc||image.getAttribute('src');
        if(!src)throw Error('Image unavailable');
        const blob=await hatSkinPng(src), url=URL.createObjectURL(blob);
        const d=document.createElement('dialog');d.className='nx-mobile-dialog';
        const title=document.createElement('strong');title.textContent='Save skin image';
        const p=document.createElement('p');p.textContent='Clipboard unavailable. Save or share the PNG instead.';
        const a=document.createElement('a');a.textContent='Download PNG';a.href=url;
        a.download=(String(label).replace(/[^a-z0-9_-]+/gi,'-').slice(0,64)||'nexus-skin')+'.png';
        const img=document.createElement('img');img.src=url;img.alt=label;
        const close=document.createElement('button');close.type='button';close.textContent='Close';
        close.onclick=()=>d.close();
        d.append(title,p,img,a);
        if(typeof File==='function'&&navigator.share&&navigator.canShare){
            const f=new File([blob],a.download,{type:'image/png'});
            let can=false;try{can=navigator.canShare({files:[f]});}catch{}
            if(can){const b=document.createElement('button');b.type='button';b.textContent='Share PNG';b.onclick=async()=>{try{await navigator.share({files:[f]});}catch{}};d.append(b);}
        }
        d.append(close);d.addEventListener('close',()=>{URL.revokeObjectURL(url);d.remove();},{once:true});
        document.body.append(d);
        try{d.showModal();}catch(e){URL.revokeObjectURL(url);d.remove();throw e;}
    })();
}
function nxMobileLoadArtwork(img, token, active, success, failure){
    // Decode at most 16MP; reduce large phone photos before editing. The editor
    // still exports its original 128x128 PNG and never uploads the source file.
    const w=img.naturalWidth,h=img.naturalHeight;
    if(!w||!h||w*h>16000000||Math.max(w,h)>8192){failure('Maximum input: 16 megapixels / 8192px');return;}
    if(Math.max(w,h)<=2048){success(img);return;}
    const c=document.createElement('canvas'),s=2048/Math.max(w,h);
    c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
    try{
        const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
        ctx.drawImage(img,0,0,c.width,c.height);
        c.toBlob(blob=>{
            c.width=c.height=1;
            if(!active(token))return;
            if(!blob){failure('Could not resize image');return;}
            const resized=new Image(),url=URL.createObjectURL(blob);
            resized.onload=()=>{URL.revokeObjectURL(url);if(active(token))success(resized);};
            resized.onerror=()=>{URL.revokeObjectURL(url);if(active(token))failure('Could not resize image');};
            resized.src=url;
        },'image/png');
    }catch{c.width=c.height=1;failure('Could not resize image');}
}
function nxMobileInit(){
    const root=document.documentElement;
    if(!root){document.addEventListener('DOMContentLoaded',nxMobileInit,{once:true});return;}
    if(get('nx-mobile-style'))return;
    const style=document.createElement('style');style.id='nx-mobile-style';
    style.textContent=`
    html.nx-mobile {--nx-vw:100vw;--nx-vh:100vh;--nx-vx:0px;--nx-vy:0px;--nx-pad:6px;--nx-bg:#29333b;--nx-fg:#e3e9ec;}
    html.nx-mobile #pop-settings.aio-slate-panel {box-sizing:border-box!important;min-width:0!important;min-height:0!important;width:min(760px,calc(var(--nx-vw) - 16px))!important;max-width:calc(var(--nx-vw) - 16px)!important;max-height:calc(var(--nx-vh) - 16px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))!important;overflow:hidden!important;}
    html.nx-mobile #pop-settings .aio-slate-content,html.nx-mobile #pop-settings.aio-slate-content {width:100%!important;min-width:0!important;min-height:0!important;max-height:calc(var(--nx-vh) - 20px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain;touch-action:pan-y;box-sizing:border-box!important;padding:0 10px 12px!important;font:14px/1.45 system-ui,sans-serif!important;}
    html.nx-mobile #pop-settings.aio-slate-content {overflow-y:auto!important;}
    html.nx-mobile #pop-settings #aio-slate-top {position:sticky!important;top:0!important;left:auto!important;right:auto!important;z-index:12;min-height:48px;box-sizing:border-box;background:var(--nx-bg);padding:2px 0;}
    html.nx-mobile #pop-settings #aio-slate-nav {position:sticky!important;top:48px!important;left:auto!important;right:auto!important;width:100%!important;max-width:100%;display:flex!important;flex-direction:row!important;overflow:auto hidden;overscroll-behavior-x:contain;touch-action:pan-x;gap:4px;padding:4px 0 7px!important;border:0!important;border-bottom:1px solid #53616b!important;background:var(--nx-bg);z-index:11;box-sizing:border-box;scrollbar-width:thin;}
    html.nx-mobile #pop-settings #aio-slate-nav button {flex:0 0 auto;white-space:nowrap!important;padding:7px 12px!important;}
    html.nx-mobile #pop-settings :is(button,select,.aio-bind,.aio-skin-tab),html.nx-mobile #aio-secret-dialog :is(button,input),html.nx-mobile .nx-mobile-dialog :is(button,a,select) {min-height:44px;box-sizing:border-box;touch-action:manipulation;}
    html.nx-mobile #pop-settings :is(input[type=text],input[type=password],input[type=number],input[type=file],select,textarea),html.nx-mobile #aio-secret-dialog input,html.nx-mobile .nx-mobile-dialog select {font-size:16px!important;max-width:100%;min-width:0;}
    html.nx-mobile #pop-settings .aio-row {min-height:44px;gap:8px;box-sizing:border-box;overflow-wrap:anywhere;}
    html.nx-mobile #pop-settings .aio-row label {min-width:0;}
    html.nx-mobile #pop-settings #aio-options input[type=checkbox] {width:44px!important;min-width:44px!important;height:28px!important;}
    html.nx-mobile #pop-settings #aio-options input[type=checkbox]:after {width:18px;height:18px;top:4px;left:4px;}
    html.nx-mobile #pop-settings #aio-options input[type=checkbox]:checked:after {left:20px;}
    html.nx-mobile #pop-settings .aio-skin-tabs {flex-wrap:wrap;}
    html.nx-mobile #pop-settings .aio-skin-grid {grid-template-columns:repeat(auto-fit,minmax(min(100%,124px),1fr))!important;max-height:none!important;overflow:visible!important;gap:8px!important;}
    html.nx-mobile #pop-settings .aio-skin-card {min-height:118px!important;overflow-wrap:anywhere;}
    html.nx-mobile #pop-settings .aio-skin-tile>.aio-skin-card {padding-top:6px!important;}
    html.nx-mobile #pop-settings .aio-skin-actions :is(.aio-skin-copy,.nx-skin-star) {width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;}
    html.nx-mobile #pop-settings .aio-skin-copy {width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;}
    html.nx-mobile #pop-settings .aio-community-editor {min-width:0;grid-template-columns:minmax(0,1fr);}
    html.nx-mobile #pop-settings .aio-community-preview {max-width:100%;height:auto!important;aspect-ratio:1;}
    html.nx-mobile #pop-settings .aio-community-controls {grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))!important;gap:8px;}
    html.nx-mobile #pop-settings .aio-community-slider {font-size:13px;gap:5px;}
    html.nx-mobile #pop-settings input[type=range] {height:44px;touch-action:pan-y;}
    html.nx-mobile #pop-settings .aio-community-toolbar {gap:8px;}
    html.nx-mobile #pop-settings .aio-community-toolbar select {max-width:100%;}
    html.nx-mobile #pop-settings .aio-community-tile :is(button,a) {max-width:100%;white-space:normal;overflow-wrap:anywhere;}
    html.nx-mobile #pop-settings .aio-appearance-copy small {display:block!important;}
    html.nx-mobile #pop-settings .aio-appearance-copy {overflow-wrap:anywhere;}
    html.nx-mobile #pop-settings .aio-appearance-card {min-width:0;}
    /* A single scroll owner avoids the clipped second row in short landscape.
       Do not override display, native close, visibility or purchase handlers. */
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-large {position:fixed!important;left:calc(var(--nx-vx) + var(--nx-vw)/2)!important;top:calc(var(--nx-vy) + 6px + env(safe-area-inset-top,0px))!important;transform:translateX(-50%)!important;width:min(760px,calc(var(--nx-vw) - 16px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)))!important;max-width:calc(var(--nx-vw) - 16px)!important;max-height:calc(var(--nx-vh) - 12px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))!important;min-height:0!important;height:auto!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain;touch-action:pan-y;box-sizing:border-box!important;padding:8px!important;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-large #hat_menu_content {height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;flex:0 0 auto!important;touch-action:pan-y;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-large .aio-hat-grid {grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr))!important;gap:8px!important;align-items:stretch!important;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-large .menu-item:not([data-aio-retired-hat]) {flex-direction:column!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:center!important;gap:4px!important;min-width:0!important;min-height:0!important;padding:6px!important;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item:not([data-aio-retired-hat]) .column-flex-extra:has(.header) {display:flex!important;flex-direction:column!important;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-transparent .menu-item:not([data-aio-retired-hat]) .header {display:block!important;white-space:normal!important;text-align:center!important;font-size:12px!important;line-height:1.2!important;overflow-wrap:anywhere!important;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu.aio-hat-large .menu-item:not([data-aio-retired-hat]) .hat_action_button {min-height:44px!important;min-width:64px!important;max-width:100%!important;width:auto!important;font-size:13px!important;padding:7px 10px!important;touch-action:manipulation;}
    html.nx-mobile #hat-menu#hat-menu#hat-menu #aio-hat-transparent {min-height:44px!important;height:auto!important;touch-action:manipulation;}
    html.nx-mobile #aio-native-hat-hover {display:none!important;}
    html.nx-mobile #aio-live-servers {max-width:calc(var(--nx-vw) - 16px)!important;max-height:calc(var(--nx-vh) - 24px)!important;overflow:auto!important;overscroll-behavior:contain;touch-action:pan-y;}
    html.nx-mobile #aio-live-servers:not([hidden]) {z-index:2147483641!important;}
    html.nx-mobile #aio-live-servers .aio-server-rows {max-height:calc(var(--nx-vh) - 110px)!important;touch-action:pan-y;overscroll-behavior:contain;}
    html.nx-mobile #aio-live-servers .aio-server-row {min-height:44px;}
    html.nx-mobile #homepage :is(#nickname,#server-select) {font-size:16px!important;max-width:100%;}
    html.nx-mobile #homepage :is(#play,.game-mode,#ffa-mode,#sandbox-mode,#event-mode) {min-height:44px;touch-action:manipulation;}
    html.nx-mobile #aio-server-lock-home {touch-action:manipulation;}
    html.nx-mobile #aio-peer-hat-list {max-width:min(220px,calc(var(--nx-vw) - 16px));max-height:calc(var(--nx-vh) - 16px);overflow:hidden;overflow-wrap:anywhere;}
    html.nx-mobile #nx-mobile-dock {position:fixed;z-index:2147483644;display:flex;flex-direction:column;gap:5px;max-width:calc(var(--nx-vw) - 12px);max-height:calc(var(--nx-vh) - 12px);font:600 12px/1.2 system-ui,sans-serif;color:var(--nx-fg);pointer-events:auto;user-select:none;-webkit-user-select:none;}
    #nx-mobile-dock[hidden],#nx-mobile-dock [hidden],html:not(.nx-mobile) #nx-mobile-dock {display:none!important;}
    html.nx-mobile #nx-mobile-dock button {min-width:44px;min-height:44px;border:1px solid #8199a6;border-radius:8px;background:#29333bec;color:#e3e9ec;font:600 12px/1.2 system-ui,sans-serif;padding:6px 9px;box-sizing:border-box;touch-action:manipulation;cursor:pointer;}
    html.nx-mobile #nx-mobile-dock button[aria-pressed=true] {background:#47616c;border-color:#c3dce8;}
    html.nx-mobile #nx-mobile-dock button:disabled {opacity:.5;}
    html.nx-mobile #nx-mobile-dock [data-nx-action=toggle],html.nx-mobile #nx-mobile-dock [data-nx-hold] {touch-action:none;}
    html.nx-mobile #nx-mobile-actions {display:flex;flex-wrap:wrap;gap:5px;max-width:min(210px,calc(var(--nx-vw) - 12px));max-height:calc(var(--nx-vh) - 62px);overflow:auto;touch-action:pan-y;overscroll-behavior:contain;}
    html.nx-mobile :is(#aio-secret-dialog,.nx-mobile-dialog) {box-sizing:border-box;max-width:calc(var(--nx-vw) - 18px)!important;max-height:calc(var(--nx-vh) - 18px)!important;overflow:auto!important;overscroll-behavior:contain;touch-action:pan-y;color:#e3e9ec;background:#29333b;border:1px solid #71838e;border-radius:10px;padding:14px;font:14px/1.4 system-ui,sans-serif;}
    html.nx-mobile .nx-mobile-dialog {width:min(360px,calc(var(--nx-vw) - 18px));}
    html.nx-mobile .nx-mobile-dialog :is(button,a,select) {display:block;width:100%;margin:8px 0;padding:10px;border:1px solid #71838e;border-radius:6px;background:#40545c;color:#fff;text-align:center;text-decoration:none;}
    html.nx-mobile .nx-mobile-dialog img {display:block;max-width:100%;max-height:160px;object-fit:contain;margin:8px auto;}
    @media(prefers-reduced-motion:reduce){html.nx-mobile #nx-mobile-dock *{transition:none!important;}}
    `;
    (document.head||root).append(style);
    let dock=null,actionsBox=null,expanded=false,servers=false,drag=null,hold=null,raf=0,timer=0,suppressClickUntil=0;
    const buttons=new Map();
    const viewport=()=>{const v=window.visualViewport;return {x:v?.offsetLeft||0,y:v?.offsetTop||0,w:v?.width||innerWidth,h:v?.height||innerHeight};};
    const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));
    function position(){
        if(!dock||dock.hidden||drag)return;
        const v=viewport(),r=dock.getBoundingClientRect();
        const p=cfg.nxMobileDockPosition;
        const x=clamp(v.x+(p?.x??0)*Math.max(0,v.w-r.width-12)+6,v.x+6,v.x+v.w-r.width-6);
        const y=clamp(v.y+(p?.y??.43)*Math.max(0,v.h-r.height-12)+6,v.y+6,v.y+v.h-r.height-6);
        dock.style.left=x+'px';dock.style.top=y+'px';
    }
    function cancelHold(){
        if(!hold)return;
        const h=hold;hold=null;clearTimeout(h.timer);h.button.setAttribute('aria-pressed','false');
        if(h.started&&holdOneCode===h.code)stopHoldOne();
        try{if(h.button.hasPointerCapture(h.id))h.button.releasePointerCapture(h.id);}catch{}
    }
    function startHold(e,b){
        if(hold||holdOneDown||!alive||blocked())return;
        const code=b.dataset.nxHold;
        if(Object.keys(bindings).some(k=>cfg[k]===code))return;
        const h={id:e.pointerId,code,button:b,started:false,timer:0};hold=h;
        try{b.setPointerCapture(h.id);}catch{}
        h.timer=setTimeout(()=>{
            if(hold!==h||holdOneDown||!alive||blocked()||capture||ws?.readyState!==1||ws.bufferedAmount>=2048||Object.keys(bindings).some(k=>cfg[k]===code))return cancelHold();
            const slot=holdOneWeaponSlot(heldItem);
            if(slot<0)return cancelHold();
            // Long press begins from the actual current weapon. Do not send
            // a fake keydown or change native last-weapon state on short taps.
            holdOneDown=true;holdOneCode=code;holdOneSocket=ws;
            holdOneStarted=performance.now()-HOLD_ONE_THRESHOLD;holdOneSlot=slot;
            holdOneLastSent=performance.now();holdOneWeaponIds[slot]=heldItem;
            holdSpinMouse=null;h.started=true;b.setAttribute('aria-pressed','true');
            holdOneTimer=setTimeout(holdOneTick,HOLD_ONE_INTERVAL);
        },HOLD_ONE_THRESHOLD);
    }
    function makeDock(){
        if(dock||!document.body)return;
        dock=document.createElement('div');dock.id='nx-mobile-dock';dock.hidden=true;dock.setAttribute('aria-label','NEXUS mobile controls');
        const add=(parent,id,label,desc,held)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.title=desc||label;b.setAttribute('aria-label',desc||label);if(held){b.dataset.nxHold=held;b.setAttribute('aria-pressed','false');}else b.dataset.nxAction=id;parent.append(b);buttons.set(id,b);return b;};
        const toggle=add(dock,'toggle','NX','Open NEXUS controls; drag to move');toggle.setAttribute('aria-expanded','false');
        actionsBox=document.createElement('div');actionsBox.id='nx-mobile-actions';actionsBox.hidden=true;dock.append(actionsBox);
        add(actionsBox,'settings','Settings','Open NEXUS settings');add(actionsBox,'menu','Menu','Toggle main menu');
        add(actionsBox,'mill','Mill','Toggle Auto PowerMill');add(actionsBox,'heal','Heal','Use food once');
        add(actionsBox,'hold1','Hold 1','Hold to swap weapons; tap native slot for normal selection','Digit1');
        add(actionsBox,'hold2','Hold 2','Hold for swap and spin; tap native slot for normal selection','Digit2');
        add(actionsBox,'servers','Servers','Show or hide live server list');
        add(actionsBox,'reset','Reset','Reset NEXUS dock and peer panel position');
        document.body.append(dock);
    }
    function setExpanded(value){expanded=value;actionsBox.hidden=!expanded;buttons.get('toggle').setAttribute('aria-expanded',String(expanded));if(!expanded)cancelHold();position();}
    function toggleServers(){nxServerTogglePanel();refresh();}
    function act(id){
        if(id==='toggle'){setExpanded(!expanded);return;}
        if(id==='settings'){setExpanded(false);toggleSettings();}
        else if(id==='menu'&&alive){setExpanded(false);toggleMenu();}
        else if(id==='mill'&&alive&&!blocked())toggleMill();
        else if(id==='heal'&&alive&&!blocked())manualHealOnce();
        else if(id==='servers')toggleServers();
        else if(id==='reset'){delete cfg.nxMobileDockPosition;delete cfg.peerHatPosition;save();positionPeerHatList();position();}
        refresh();
    }
    function openKeyPicker(field){
        if(!Object.prototype.hasOwnProperty.call(bindings,field)||get('nx-mobile-key-dialog'))return;
        capture=null;stop();syncUI();
        const d=document.createElement('dialog');d.id='nx-mobile-key-dialog';d.className='nx-mobile-dialog';
        const title=document.createElement('strong');title.textContent='Keyboard shortcut: '+bindings[field];
        const help=document.createElement('p');help.textContent='Optional physical keyboard. Touch buttons work independently.';
        const select=document.createElement('select');select.setAttribute('aria-label','Keyboard shortcut');
        const choices=new Set([cfg[field],'Escape','Space','Enter','Backspace',...Array.from({length:26},(_,i)=>'Key'+String.fromCharCode(65+i)),...Array.from({length:10},(_,i)=>'Digit'+i),...Array.from({length:12},(_,i)=>'F'+(i+1))]);
        for(const code of choices){const o=document.createElement('option');o.value=code;o.textContent=keyLabel(code);o.disabled=moveKeys.has(code)||Object.keys(bindings).some(k=>k!==field&&cfg[k]===code);select.append(o);}
        select.value=cfg[field];
        const ok=document.createElement('button');ok.type='button';ok.textContent='Save';ok.onclick=()=>{const c=select.value;if(c&&!moveKeys.has(c)&&!Object.keys(bindings).some(k=>k!==field&&cfg[k]===c)){cfg[field]=c;save();syncUI();}d.close();};
        const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>d.close();
        d.append(title,help,select,ok,cancel);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
    }
    function refresh(){
        if(!root.classList.contains('nx-mobile')||!dock)return;
        const home=visible(get('homepage')),overlay=['pop-ui','hat-menu','clan-menu','pop-progress-loss','pop-disconnected','pop-kick','pop-error','pop-death','chat-wrapper'].some(id=>visible(get(id)))||!!document.querySelector('dialog[open]');
        const hide=document.hidden||overlay||(!home&&!alive);
        if(hide){cancelHold();if(expanded)setExpanded(false);}
        dock.hidden=hide;
        if(!home||overlay){servers=false;root.classList.remove('nx-mobile-servers-open');}
        for(const id of ['menu','mill','heal','hold1','hold2'])buttons.get(id).hidden=!alive||(id==='mill'&&!secretAuthorized);
        for(const id of ['mill','heal','hold1','hold2'])buttons.get(id).disabled=!alive||home||blocked()||(id==='mill'&&!secretAuthorized);
        buttons.get('servers').hidden=!home||!cfg.liveServers;
        buttons.get('servers').setAttribute('aria-pressed',String(serverListPanel?.hidden===false));
        buttons.get('mill').setAttribute('aria-pressed',String(secretAuthorized&&!!cfg.autoPowerMill));
        if(hold&&(!alive||blocked()||(hold.started&&!holdOneDown)))cancelHold();
        position();
    }
    function update(){
        raf=0;const on=nxMobileIsTouch();root.classList.toggle('nx-mobile',on);
        if(!on){cancelHold();if(dock)dock.hidden=true;if(timer){clearInterval(timer);timer=0;}root.classList.remove('nx-mobile-servers-open');return;}
        const v=viewport();for(const [k,n] of Object.entries({vw:v.w,vh:v.h,vx:v.x,vy:v.y}))root.style.setProperty('--nx-'+k,n+'px');
        makeDock();refresh();if(!timer)timer=setInterval(()=>{makeDock();refresh();},250);
    }
    function schedule(){if(!raf)raf=requestAnimationFrame(update);}
    const inside=e=>dock&&!dock.hidden&&e.target instanceof Element&&dock.contains(e.target);
    const block=e=>{e.stopImmediatePropagation();};
    // Early capture only for the NEXUS dock, never the game canvas or native UI.
    window.addEventListener('pointerdown',e=>{
        if(e.isTrusted)suppressClickUntil=0;
        if(!inside(e)||!e.isTrusted)return;block(e);const b=e.target.closest('button');if(!b||b.disabled)return;
        if(b.dataset.nxHold){if(e.cancelable)e.preventDefault();startHold(e,b);return;}
        if(b.dataset.nxAction==='toggle'&&e.button===0&&!drag){const r=dock.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false,button:b};try{b.setPointerCapture(e.pointerId);}catch{}if(e.cancelable)e.preventDefault();}
    },true);
    window.addEventListener('pointermove',e=>{
        if(!inside(e)&&drag?.id!==e.pointerId&&hold?.id!==e.pointerId)return;block(e);
        if(drag?.id!==e.pointerId)return;
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7)drag.moved=true;
        if(!drag.moved)return;
        const v=viewport(),r=dock.getBoundingClientRect();dock.style.left=clamp(e.clientX-drag.dx,v.x+6,v.x+v.w-r.width-6)+'px';dock.style.top=clamp(e.clientY-drag.dy,v.y+6,v.y+v.h-r.height-6)+'px';
    },true);
    function end(e){
        if(!inside(e)&&drag?.id!==e.pointerId&&hold?.id!==e.pointerId)return;block(e);
        if(e.type==='pointerup'&&(hold?.id===e.pointerId||drag?.id===e.pointerId))suppressClickUntil=performance.now()+500;
        if(hold?.id===e.pointerId)cancelHold();
        if(drag?.id===e.pointerId){const d=drag;drag=null;try{if(d.button.hasPointerCapture(d.id))d.button.releasePointerCapture(d.id);}catch{}
            if(d.moved){const v=viewport(),r=dock.getBoundingClientRect();cfg.nxMobileDockPosition={x:clamp((r.left-v.x-6)/Math.max(1,v.w-r.width-12),0,1),y:clamp((r.top-v.y-6)/Math.max(1,v.h-r.height-12),0,1)};save();}
            else if(e.type==='pointerup')act('toggle');position();
        }
    }
    for(const t of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(t,end,true);
    for(const t of ['mousedown','mouseup','mousemove','touchstart','touchend','touchmove','touchcancel','contextmenu','dblclick'])window.addEventListener(t,e=>{if(inside(e)){block(e);if(t==='contextmenu'&&e.cancelable)e.preventDefault();}},{capture:true,passive:t!=='contextmenu'});
    window.addEventListener('click',e=>{
        if(!root.classList.contains('nx-mobile')||!e.isTrusted||!(e.target instanceof Element))return;
        if(performance.now()<suppressClickUntil&&inside(e)){suppressClickUntil=0;block(e);e.preventDefault();return;}
        if(inside(e)){block(e);e.preventDefault();const b=e.target.closest('button');if(!b||b.disabled)return;const id=b.dataset.nxAction;if(id&&(id!=='toggle'||e.detail===0))act(id);return;}
        const b=e.target.closest('#pop-settings [data-aio-bind]');if(b){block(e);e.preventDefault();openKeyPicker(b.dataset.aioBind);}
    },true);
    function clear(){cancelHold();drag=null;if(expanded&&actionsBox)setExpanded(false);servers=false;root.classList.remove('nx-mobile-servers-open');}
    window.addEventListener('blur',clear);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();schedule();});
    window.addEventListener('resize',schedule);window.addEventListener('orientationchange',()=>{clear();schedule();});
    window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);
    for(const q of ['(pointer: coarse)','(hover: none)']){const m=window.matchMedia(q);if(m.addEventListener)m.addEventListener('change',schedule);else m.addListener?.(schedule);}
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});
    update();
}


    // Gamepad support: local input only; no new relay data or credentials.
    const nxPadDefaults={enabled:true,buttonHud:true,custom:false,localAimSync:true,visualOffset:0,dead:.24,mx:0,my:1,ax:2,ay:3,moveY:false,aimY:false,primary:0,secondary:1,heal:2,build:3,spike:4,trap:5,hold1:-1,hold2:-1,mappingRevision:2,mill:6,attack:7,settings:8,menu:9,shop:10,auto:11,up:12,down:13,left:14,right:15,slot:3};
    const nxPadActions={primary:'Primary / confirm',secondary:'Secondary / back',heal:'Select Food',build:'Select build slot',spike:'Select Spike',trap:'Select Trap',hold1:'Hold 1',hold2:'Hold 2',mill:'Auto PowerMill',attack:'Attack (hold)',settings:'Settings',menu:'Main menu',shop:'Hat Shop',auto:'Auto attack',up:'D-pad up',down:'D-pad down',left:'D-pad left',right:'D-pad right'};
    let nxPadVisualStats={draws:0,lastAt:0,lastNative:0,lastApplied:0,swing:0,kind:''},nxPadLastAttackAt=-Infinity;
    let nxPadState=null,nxPadUIAt=0,nxPadDevice='',nxPadRaw='',nxPadStatus='Press a controller button to detect it.',nxPadLearn=null,nxPadLife=-1;
    const nxPadNames=['A','B','X','Y','LB','RB','LT','RT','Select / Back','Start','L3','R3','D-pad ↑','D-pad ↓','D-pad ←','D-pad →','Home'];
    const nxPadActionKeys=Object.keys(nxPadActions);
    let nxPadHud=null,nxPadHudTimer=null;
    function nxPadPressedEdges(buttons,previous,armed){
        let edges=null;
        for(let i=0;i<Math.max(buttons.length,previous.length);i++){
            const b=buttons[i],down=!!b&&(b.pressed||b.value>=.55);
            if(armed&&down&&!previous[i]){if(!edges)edges=[];edges.push(i);}
            previous[i]=down;
        }
        return edges;
    }
    function nxPadButtonMessage(ids,c,buildType){
        return ids.map(id=>{
            const k=nxPadActionKeys.find(k=>c[k]===id);
            const action=k==='attack'?(buildType==='food'?'Eat Food':buildType?'Place '+(buildType==='spike'?'Spike':'Trap'):'Attack'):k?nxPadActions[k]:'Unassigned';
            return nxPadName(id)+' · '+nxLangText(action);
        }).join('   |   ');
    }
    function nxPadHideHud(){
        if(nxPadHudTimer!==null){clearTimeout(nxPadHudTimer);nxPadHudTimer=null;}
        if(nxPadHud&&!nxPadHud.hidden)nxPadHud.hidden=true;
    }
    function nxPadShowHud(message){
        if(!document.body||document.hidden||!message)return;
        if(!nxPadHud?.isConnected){
            nxPadHud=document.createElement('div');nxPadHud.id='nx-gamepad-hud';nxPadHud.setAttribute('role','status');
            nxPadHud.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;transform:translateX(-50%);z-index:2147483640;pointer-events:none;max-width:min(76vw,480px);box-sizing:border-box;padding:6px 12px;border:1px solid #71838e;border-radius:6px;background:#202b33ef;color:#edf3f5;font:600 13px/1.35 system-ui,sans-serif;text-align:center;overflow-wrap:anywhere;contain:layout paint style;';
            document.body.append(nxPadHud);
        }
        setText(nxPadHud,message);nxPadHud.hidden=false;
        if(nxPadHudTimer!==null)clearTimeout(nxPadHudTimer);
        nxPadHudTimer=setTimeout(()=>{nxPadHudTimer=null;if(nxPadHud)nxPadHud.hidden=true;},1400);
    }
    function nxPadNotice(s,p,c,active){
        if(!s.rawButtons)s.rawButtons=[];
        const edges=nxPadPressedEdges(p.buttons,s.rawButtons,active&&s.gameArmed&&c.buttonHud);
        if(edges)nxPadShowHud(nxPadButtonMessage(edges,c,s.buildType));
    }
    function nxPadMigrate(saved){
        const c=Object.assign({},nxPadDefaults,saved||{});
        if(saved&&saved.shop===undefined&&Object.keys(nxPadActions).some(k=>k!=='shop'&&saved[k]===10))c.shop=-1;
        if(saved?.mappingRevision!==2){
            for(const k of Object.keys(nxPadActions))if(k!=='spike'&&k!=='trap'&&(c[k]===4||c[k]===5))c[k]=-1;
            c.spike=4;c.trap=5;c.mappingRevision=2;
        }
        return c;
    }
    function nxPadName(i){
        return i<0?'Unassigned':nxPadNames[i]||'Button '+(i+1);
    }
    function nxPadRemap(c,k,id){
        if(!Object.prototype.hasOwnProperty.call(nxPadActions,k)||!Number.isInteger(id)||id< -1||id>63)return c;
        const out={...c,mappingRevision:2};
        const old=out[k];
        if(id>=0&&old!==id){
            const conflicts=Object.keys(nxPadActions).filter(a=>a!==k&&out[a]===id);
            for(const a of conflicts)out[a]=-1;
            if(conflicts.length===1&&old>=0&&!Object.keys(nxPadActions).some(a=>a!==k&&out[a]===old))out[conflicts[0]]=old;
        }
        out[k]=id;return out;
    }
    function nxPadRefreshBindings(){
        const c=nxPadConfig();
        for(const e of document.querySelectorAll('#nx-gamepad-panel [data-nx-pad-bind]')){
            const k=e.dataset.nxPadBind,learning=nxPadLearn?.k===k;
            const label=learning?'Press a button…':nxPadName(c[k]);
            setText(e,label);e.setAttribute('aria-pressed',String(learning));
        }
    }
    function nxPadAssign(k,id){
        nxPadStop(nxPadState);
        cfg.nxGamepad=nxPadRemap(nxPadConfig(),k,id);save();nxPadRefreshBindings();
    }
    function nxPadCancelLearn(){
        nxPadLearn=null;nxPadRefreshBindings();
    }
    let nxPadCachedSource,nxPadCachedConfig;
    function nxPadConfig(){
        if(nxPadCachedConfig&&nxPadCachedSource===cfg.nxGamepad)return nxPadCachedConfig;
        const c=nxPadMigrate(cfg.nxGamepad);
        for(const k of Object.keys(nxPadActions))if(!Number.isInteger(c[k])||c[k]<-1||c[k]>63)c[k]=nxPadDefaults[k];
        for(const k of ['mx','my','ax','ay'])if(!Number.isInteger(c[k])||c[k]<0||c[k]>15)c[k]=nxPadDefaults[k];
        c.dead=Math.max(.10,Math.min(.65,Number(c.dead)||.24));
        c.visualOffset=[-180,-90,0,90,180].includes(c.visualOffset)?c.visualOffset:0;
        c.slot=Math.max(3,Math.min(12,Number.isInteger(c.slot)?c.slot:3));
        nxPadCachedSource=cfg.nxGamepad;nxPadCachedConfig=c;return c;
    }
    function nxPadVector(x,y,dead){
        x=Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
        y=Number.isFinite(y)?Math.max(-1,Math.min(1,y)):0;
        return Math.hypot(x,y)<dead?[0,0]:[x,y];
    }
    function nxPadMask(x,y,up,down,left,right){
        const mag=Math.hypot(x,y),threshold=mag*.383;
        const u=up||(mag>0&&y< -threshold),d=down||(mag>0&&y>threshold);
        const l=left||(mag>0&&x< -threshold),r=right||(mag>0&&x>threshold);
        return (u&&!d?1:0)|(d&&!u?2:0)|(l&&!r?4:0)|(r&&!l?8:0);
    }
    // The local game renderer follows input coordinates, not only network aim.
    // Use viewport coordinates and a virtual point inside the actual canvas.
    function nxPadAimPoint(rect,angle,magnitude=1){
        if(!rect||!(rect.width>0&&rect.height>0)||!Number.isFinite(angle))return null;
        const radius=Math.min(rect.width,rect.height)*(.18+.21*Math.max(0,Math.min(1,magnitude)));
        return {x:rect.left+rect.width/2+Math.cos(angle)*radius,y:rect.top+rect.height/2+Math.sin(angle)*radius};
    }
    function nxPadCanvasRect(s,now,canvas=get('game-canvas')){
        if(!canvas||!canvas.isConnected)return null;
        if(s.rectCanvas!==canvas||!s.rect||now-(s.rectAt||0)>=250||s.rectWidth!==innerWidth||s.rectHeight!==innerHeight){
            s.rectCanvas=canvas;s.rect=canvas.getBoundingClientRect();s.rectAt=now;s.rectWidth=innerWidth;s.rectHeight=innerHeight;
        }
        return s.rect;
    }
    function nxPadAimBytes(angle){
        // Half-degree steps are finer than typical stick jitter; suppress
        // repeated tiny direction changes without changing the visual heading.
        const step=Math.PI/360;
        return spinAngleBytes(Math.round(angle/step)*step);
    }
    function nxPadMenuDiagnostics(){
        return cfg.slateTab==='gamepad'&&visible(get('pop-settings'))&&visible(get('pop-ui'));
    }
    function nxPadNativeAim(s,angle,magnitude){
        const canvas=get('game-canvas');
        if(!canvas||!canvas.isConnected||typeof MouseEvent!=='function')return false;
        const r=nxPadCanvasRect(s,performance.now(),canvas),point=nxPadAimPoint(r,angle,magnitude);
        if(!point)return false;
        const previous=s.nativeAimPoint;
        const options={bubbles:true,cancelable:true,composed:true,view:window,clientX:point.x,clientY:point.y,button:0,buttons:0,movementX:previous?point.x-previous.x:0,movementY:previous?point.y-previous.y:0};
        // No synthetic clicks or attacks. The existing gamepad attack path
        // remains responsible for pressing and releasing attack.
        if(typeof PointerEvent==='function'){
            try{canvas.dispatchEvent(new PointerEvent('pointermove',{...options,pointerId:1,pointerType:'mouse',isPrimary:true}));}catch{}
        }
        try{canvas.dispatchEvent(new MouseEvent('mousemove',options));}catch{return false;}
        s.nativeAimPoint=point;return true;
    }
    function nxPadVisualAim(){
        if(creatorDirectionActive(performance.now()))return null;
        const s=nxPadState;
        if(!s?.visualAim||!s.gameArmed||!s.armed||s.socket!==ws||!alive||document.hidden||holdSpinActive||cfg.nxGamepad?.localAimSync===false)return null;
        return s.visualAim;
    }
    function nxPadSend(socket,...bytes){
        if(!socket||socket!==ws||!alive||socket.readyState!==1||(socket.bufferedAmount>=2048&&bytes[0]!==15&&bytes[0]!==18))return false;
        try{socket.send(new Uint8Array(bytes));return true;}catch{return false;}
    }
    function nxPadStop(s,forget=true){
        if(!s)return;
        if(s.holdOwned&&holdOneDown&&holdOneSocket===s.socket&&holdOneCode===s.holdOwned)stopHoldOne();
        s.holdOwned=null;s.holdStart=null;
        if(s.attackOwned){nxPadSend(s.socket,18);s.attackOwned=false;}
        nxPadLastAttackAt=-Infinity;
        if(s.moveOwned){nxPadSend(s.socket,15);s.moveOwned=0;}
        s.lastAim=null;s.visualAim=null;s.nativeAimAt=0;s.nativeAimPoint=null;s.rect=null;s.aimSentAt=0;s.attackWaitRelease=false;s.armed=false;s.gameArmed=false;
        if(forget){s.prev={};s.rawButtons=[];nxPadHideHud();nxPadClearNav();}
    }
    function nxPadSet(k,value){
        nxPadStop(nxPadState);
        cfg.nxGamepad={...nxPadConfig(),[k]:value};save();
    }
    function nxPadButtons(p,c){
        const result={};
        for(const k of nxPadActionKeys){
            const b=p.buttons[c[k]];
            result[k]=!!b&&(b.pressed||b.value>=.55);
        }
        if(result.shop){result.menu=false;result.settings=false;}
        return result;
    }
    // Menu navigation tracks the actual native DOM node, not document focus.
    // Custom div buttons are common in the home screen and hat store.
    const nxPadMenuSelector='button,a[href],input:not([type=hidden]),textarea,[role=button],[role=tab],[tabindex],select,.hat_action_button,.game-mode,#play,#nickname,#server-select,#ffa-mode,#sandbox-mode,#event-mode,#battleroyale-mode,.green-button,.red-button,.orange-button,.dark-blue-button,.dark-blue-button-2,.dark-blue-button-3,.menu-button,.nav-button,.pop-close,.close-button,[onclick],[onmouseup]';
    let nxPadNavRoot=null,nxPadNavNode=null,nxPadNavDirection='',nxPadNavNext=0;
    function nxPadClearNav(){
        if(nxPadNavNode)nxPadNavNode.classList.remove('nx-pad-selected');
        nxPadNavRoot=null;nxPadNavNode=null;nxPadNavDirection='';nxPadNavNext=0;
    }
    function nxPadMenuNodes(root){
        const nodes=[...root.querySelectorAll(nxPadMenuSelector)];
        if(root.id==='homepage'){
            for(const e of document.querySelectorAll('#top-wrap-left button,#top-wrap-left [role=button],#top-wrap-left [onclick],#top-wrap-left .settings-button,#aio-server-lock-home,#nx-server-toggle,#aio-live-servers button'))if(!nodes.includes(e))nodes.push(e);
        }
        const usable=nodes.filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&e.getAttribute('tabindex')!=='-1'&&!e.closest('[hidden],.aio-slate-hidden,[data-aio-retired-hat]')&&visible(e)&&getComputedStyle(e).pointerEvents!=='none');
        const set=new Set(usable);
        return usable.filter(e=>{
            for(let a=e.parentElement;a&&a!==root;a=a.parentElement)if(set.has(a))return false;
            return true;
        });
    }
    function nxPadSpatialIndex(rects,index,direction){
        if(!rects.length)return -1;
        if(index<0||index>=rects.length)return 0;
        const r=rects[index],x=r.x,y=r.y,vertical=direction==='up'||direction==='down',sign=direction==='up'||direction==='left'?-1:1;
        let best=-1,score=Infinity,wrap=-1,wrapScore=Infinity;
        for(let i=0;i<rects.length;i++){
            if(i===index)continue;
            const q=rects[i],dx=q.x-x,dy=q.y-y,along=(vertical?dy:dx)*sign,cross=Math.abs(vertical?dx:dy);
            if(along>3){
                const cost=along+cross*2.7+(cross>along*1.6?cross:0);
                if(cost<score){score=cost;best=i;}
            }
            const cost=along+cross*4;
            if(cost<wrapScore){wrapScore=cost;wrap=i;}
        }
        return best>=0?best:wrap>=0?wrap:index;
    }
    function nxPadHighlight(root,node){
        if(nxPadNavNode&&nxPadNavNode!==node)nxPadNavNode.classList.remove('nx-pad-selected');
        nxPadNavRoot=root;nxPadNavNode=node;
        if(node){node.classList.add('nx-pad-selected');node.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
    }
    function nxPadMenuDirection(b,mx,my,now){
        let dir=b.up?'up':b.down?'down':b.left?'left':b.right?'right':'';
        if(!dir&&Math.max(Math.abs(mx),Math.abs(my))>=.55)dir=Math.abs(mx)>Math.abs(my)?(mx<0?'left':'right'):(my<0?'up':'down');
        if(!dir){nxPadNavDirection='';nxPadNavNext=0;return '';}
        if(dir!==nxPadNavDirection){nxPadNavDirection=dir;nxPadNavNext=now+350;return dir;}
        if(now>=nxPadNavNext){nxPadNavNext=now+140;return dir;}
        return '';
    }
    function nxPadActivate(node){
        if(!node||!node.isConnected||!visible(node)||node.disabled)return;
        if(node.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea')){
            node.focus();return;
        }
        if(node.matches('select')){
            const opts=[...node.options].filter(o=>!o.disabled);
            if(opts.length){let i=opts.findIndex(o=>o.value===node.value);node.value=opts[(i+1)%opts.length].value;preferredManual=true;node.dispatchEvent(new Event('change',{bubbles:true}));}
            return;
        }
        if(node.closest('#hat-menu')&&node.matches('.hat_action_button')){
            const row=node.closest('.menu-item'),session=ws&&hatSessions.get(ws),now=performance.now();
            if(session){session.manualUntil=Math.max(session.manualUntil,now+1800);session.manualHat={name:row?.querySelector('.header')?.textContent.trim(),at:now};}
            // Native hat actions have historically used mouseup. Send one
            // activation only, not mouseup and click together.
            if(typeof node.onmouseup==='function'||typeof node.onclick!=='function'){
                node.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}));return;
            }
        }
        if(node.matches('#play,#server-select,#ffa-mode,#sandbox-mode,#battleroyale-mode,#event-mode,#aio-server-lock-home'))preferredManual=true;
        if(typeof node.onmouseup==='function'&&typeof node.onclick!=='function')node.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}));
        else node.click();
    }
    function nxPadMenu(root,buttons,edge,mx,my,now){
        if(!root)return;
        const direction=nxPadMenuDirection(buttons,mx,my,now),confirm=edge('primary'),fresh=nxPadNavRoot!==root||!nxPadNavNode?.isConnected||!visible(nxPadNavNode);
        if(!direction&&!confirm&&!fresh)return;
        const nodes=nxPadMenuNodes(root);if(!nodes.length){nxPadClearNav();return;}
        let index=nodes.indexOf(nxPadNavNode);
        if(fresh||index<0){
            const play=root.id==='homepage'?get('play'):null;
            index=play&&nodes.includes(play)?nodes.indexOf(play):0;
            nxPadHighlight(root,nodes[index]);
        }
        if(direction){
            if(editing())document.activeElement?.blur();
            const rects=nodes.map(e=>{const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});
            nxPadHighlight(root,nodes[nxPadSpatialIndex(rects,index,direction)]);
        }else if(confirm)nxPadActivate(nodes[index]);
    }
    // Gamepad shop is a direct local UI action, never a keyboard shortcut.
    let nxPadShopOwned=false,nxPadShopObserver=null,nxPadShopUntil=0,nxPadShopPending=false;
    const nxPadNativeShopEvents=new WeakSet();
    let nxPadLearnedShopControl=null,nxPadShopGesture=null;
    function nxPadShopHeld(){
        if((nxPadShopOwned&&visible(get('hat-menu')))||performance.now()<nxPadShopUntil)return true;
        const s=nxPadState,c=nxPadConfig();
        if(!c.enabled||!s||c.shop<0||document.hidden)return false;
        try{const b=navigator.getGamepads()?.[s.index]?.buttons[c.shop];return !!b&&(b.pressed||b.value>=.55);}catch{return false;}
    }
    function nxPadDismissHomeForShop(){
        const home=get('homepage'),shop=get('hat-menu');
        if(!alive||automationBlocked()||!home||home.contains(shop)||!visible(home))return;
        if(opened)toggleMenu();
        else home.style.display='none';
    }
    function nxPadReleaseShop(){
        nxPadShopOwned=false;nxPadShopObserver?.disconnect();nxPadShopObserver=null;
    }
    function nxPadNativeShopCode(){
        // Public current settings list T as the default. Older clients
        // persist the configured Hat Store binding at keybinds[18].
        try{
            const value=JSON.parse(localStorage.getItem('keybinds')||'null')?.[18];
            if(typeof value==='string'&&/^(Key[A-Z]|Digit[0-9]|F[1-9]|F1[0-2]|Space|Backslash|Semicolon|BracketLeft|BracketRight|Quote|Comma|Period|Slash|Minus|Equal|Backquote)$/.test(value))return value;
        }catch{}
        return 'KeyT';
    }
    function nxPadNativeShopKey(){
        const code=nxPadNativeShopCode(),key=code.startsWith('Key')?code.slice(3).toLowerCase():code.startsWith('Digit')?code.slice(5):code==='Space'?' ':code;
        const keyCode=code.startsWith('Key')?code.charCodeAt(3):code.startsWith('Digit')?code.charCodeAt(5):code==='Space'?32:0;
        for(const type of ['keydown','keyup']){
            const e=new KeyboardEvent(type,{code,key,keyCode,which:keyCode,bubbles:true,cancelable:true});
            nxPadNativeShopEvents.add(e);
            window.dispatchEvent(e);
        }
    }
    function nxPadShopControl(was){
        const shop=get('hat-menu');
        if(was)return get('hat-menu-close-button')||shop?.querySelector('.pop-close');
        const learned=nxPadLearnedShopControl;
        if(learned?.isConnected&&visible(learned))return learned;
        const selectors=['[aria-controls="hat-menu"]','[data-target="#hat-menu"]','[data-menu="hat-menu"]','#hat-menu-button','#hat-shop-button','#hat-store-button','#hat-button','#hat-shop','#shop-button','#store-button','[title="Hat Store"]','[title="Hat Shop"]','[aria-label="Hat Store"]','[aria-label="Hat Shop"]'];
        for(const selector of selectors){
            for(const node of document.querySelectorAll(selector)){
                if(!node.closest('#homepage,#pop-ui,#hat-menu')&&visible(node))return node;
            }
        }
        return null;
    }
    function nxPadNativeShopClick(node){
        if(!node?.isConnected||!visible(node))return false;
        // Let the browser run the actual game's handlers. Do not spoof
        // isTrusted, overwrite client flags, or send hat packets ourselves.
        if(typeof node.onmouseup==='function'&&typeof node.onclick!=='function'){
            node.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}));
        }else node.click();
        return true;
    }
    function nxPadObserveShopOpen(shop){
        nxPadReleaseShop();nxPadShopOwned=true;
        const home=get('homepage');
        if(home&&!home.contains(shop)&&typeof MutationObserver==='function'){
            nxPadShopObserver=new MutationObserver(()=>{
                if(!alive||!visible(shop)){nxPadReleaseShop();return;}
                if(nxPadShopOwned)nxPadDismissHomeForShop();
            });
            nxPadShopObserver.observe(home,{attributes:true,attributeFilter:['style','class','hidden']});
            nxPadShopObserver.observe(shop,{attributes:true,attributeFilter:['style','class','hidden']});
        }
        nxPadDismissHomeForShop();setupHatShop();
    }
    function nxPadToggleShop(){
        const shop=get('hat-menu');
        if(nxPadShopPending||!shop||!alive||document.hidden||visible(get('pop-ui'))||visible(get('clan-menu'))||automationBlocked())return false;
        const was=visible(shop),socket=ws,life=creatorLife;
        nxPadShopUntil=performance.now()+800;
        if(!was){nxPadDismissHomeForShop();stop();cancelMill();}
        nxPadShopPending=true;
        const valid=()=>alive&&ws===socket&&creatorLife===life&&!document.hidden&&!automationBlocked();
        const finish=()=>{
            nxPadShopPending=false;
            if(!valid())return;
            if(visible(shop)===was){nxPadShowHud('Hat Shop: native action unavailable');return;}
            if(was){nxPadReleaseShop();hideHatHover();}
            else nxPadObserveShopOpen(shop);
            nxPadClearNav();
        };
        const control=nxPadShopControl(was);
        if(control)nxPadNativeShopClick(control);else nxPadNativeShopKey();
        if(visible(shop)!==was){finish();return true;}
        // Wait for the native transition before trying the other route.
        setTimeout(()=>{
            if(!valid()){nxPadShopPending=false;return;}
            if(visible(shop)!==was){finish();return;}
            if(control)nxPadNativeShopKey();
            else {const fallback=nxPadShopControl(was);if(fallback)nxPadNativeShopClick(fallback);}
            if(visible(shop)!==was)finish();else setTimeout(finish,180);
        },180);
        return true;
    }
    function nxPadRememberShopGesture(e){
        if(!e.isTrusted||!alive||nxPadShopPending||visible(get('hat-menu'))||visible(get('homepage'))||visible(get('pop-ui')))return;
        const node=e.target instanceof Element?e.target:null;
        if(!node||node.closest('#game-canvas,#hat-menu,#nx-mobile-dock,#pop-ui,#homepage'))return;
        nxPadShopGesture={node,at:performance.now()};
        // Learn from a successful real touch rather than guessing an ID.
        setTimeout(()=>{
            const g=nxPadShopGesture;
            if(g&&g.node===node&&performance.now()-g.at<500&&visible(get('hat-menu'))&&!nxPadShopPending){
                nxPadLearnedShopControl=node.closest('button,[role=button],[onclick],[onmouseup],[id]')||node;
            }
        },80);
    }
    function nxPadNavStyle(){
        if(get('nx-pad-nav-style')||!document.documentElement)return;
        const el=document.createElement('style');el.id='nx-pad-nav-style';
        el.textContent='.nx-pad-selected{outline:3px solid #ffc16f!important;outline-offset:2px!important;box-shadow:0 0 0 2px #202b33!important;}';
        (document.head||document.documentElement).append(el);
    }
    // Select the native item category, including upgrades chosen by the game.
    // 4 = Spike, 7 = Trap/Boost slot. No attack packet is sent by LB/RB.
    function nxPadBuildSlot(kind){return kind==='spike'?4:kind==='trap'?7:null;}
    function nxPadSelectBuild(s,kind,triggerHeld){
        const slot=nxPadBuildSlot(kind),food=kind==='food'?(inventory.includes(12)?12:inventory.includes(10)?10:null):null;
        if((kind==='food'?food===null:slot===null)||!alive||blocked()||automationBlocked()||creatorPending||millJob||ws?.readyState!==1||ws.bufferedAmount>=2048)return false;
        if(holdOneDown)stopHoldOne();
        if(s.attackOwned||attacking){if(!nxPadSend(ws,18))return false;s.attackOwned=false;}
        if(autoAttacking&&!nxPadSend(ws,23,0))return false;
        s.attackWaitRelease=!!triggerHeld;
        if(!(kind==='food'?nxPadSend(ws,2,food):nxPadSend(ws,0,slot)))return false;
        s.buildType=kind;return true;
    }
    function nxPadHold(s,buttons,edge,now){
        if(s.holdOwned){
            const name=s.holdOwned==='Digit1'?'hold1':'hold2';
            if(!buttons[name]||!holdOneDown||holdOneSocket!==s.socket||holdOneCode!==s.holdOwned){
                if(holdOneDown&&holdOneSocket===s.socket&&holdOneCode===s.holdOwned)stopHoldOne();
                s.holdOwned=null;s.holdStart=null;
            }
        }
        if(!s.holdOwned&&(edge('hold1')||edge('hold2')))s.holdStart={name:edge('hold1')?'hold1':'hold2',at:now};
        const h=s.holdStart;
        if(!h||s.holdOwned)return;
        if(!buttons[h.name]){s.holdStart=null;return;}
        if(now-h.at<HOLD_ONE_THRESHOLD||holdOneDown||creatorPending||capture)return;
        const code=h.name==='hold1'?'Digit1':'Digit2',slot=holdOneWeaponSlot(heldItem);
        if(slot<0||Object.keys(bindings).some(k=>cfg[k]===code)||!holdOneAllowed()){s.holdStart=null;return;}
        holdOneDown=true;holdOneCode=code;holdOneSocket=ws;
        holdOneStarted=now-HOLD_ONE_THRESHOLD;holdOneSlot=slot;holdOneLastSent=now;
        holdOneWeaponIds[slot]=heldItem;holdSpinMouse=null;s.holdOwned=code;
        holdOneTimer=setTimeout(holdOneTick,HOLD_ONE_INTERVAL);
    }
    function nxPadPanel(){
        const section=document.createElement('section');section.dataset.aioGroup='Gamepad';section.id='nx-gamepad-panel';
        const title=document.createElement('h3');title.className='aio-skin-heading';title.textContent='Gamepad';
        const status=document.createElement('p');status.id='nx-gamepad-status';status.className='aio-hat-selected';
        const info=document.createElement('p');info.textContent='Left stick: Move / navigate • Right stick: Aim. In menus, D-pad or left stick moves the highlighted selection, A confirms, B goes back. L3 opens Hat Shop. LB selects Spike, RB selects Trap, X selects Food, RT uses the selected item. Tap a button beside an action, then press the desired button on your controller. If already assigned, the two bindings swap. Tap the same row again to cancel.';
        const live=document.createElement('p');live.id='nx-gamepad-pressed';live.style.cssText='font-size:13px;font-weight:600;overflow-wrap:anywhere;';live.textContent='Pressed: none';
        const inputs={};
        const row=(parent,label,input)=>{const r=document.createElement('label');r.className='aio-row';r.append(document.createTextNode(label),input);parent.append(r);};
        const toggle=(parent,k,label)=>{const e=document.createElement('input');e.type='checkbox';if(k==='buttonHud')e.dataset.nxHudButtonToggle='1';e.dataset.nxPadPref=k;e.checked=!!nxPadConfig()[k];e.onchange=()=>{nxPadCancelLearn();nxPadSet(k,e.checked);};inputs[k]=e;row(parent,label,e);};
        section.append(title,status);toggle(section,'enabled','Enable gamepad');toggle(section,'buttonHud','Show pressed buttons on screen');nxCompactHelp(title,info.textContent);section.append(live);
        const names=['primary','secondary','attack','heal','spike','trap','mill','auto','build','settings','menu','shop','hold1','hold2','up','down','left','right'];
        const map=document.createElement('div');map.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:6px;max-width:100%;';
        for(const k of names){
            const r=document.createElement('div');r.className='aio-row';r.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:44px;padding:4px 6px;border:1px solid #62717b;border-radius:6px;box-sizing:border-box;';
            const label=document.createElement('span');label.textContent=nxPadActions[k];label.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere;';
            const e=document.createElement('button');e.type='button';e.className='aio-bind';e.dataset.nxPadBind=k;e.textContent=nxPadName(nxPadConfig()[k]);e.setAttribute('aria-label','Change '+nxPadActions[k]);e.style.cssText='min-width:82px;min-height:44px;max-width:55%;white-space:normal;';
            e.onclick=()=>{
                if(nxPadLearn?.k===k){nxPadCancelLearn();nxPadStatus='Mapping cancelled.';nxPadUpdateUI(true);return;}
                nxPadStop(nxPadState);nxPadLearn={k,el:e,ready:false};nxPadStatus='Release buttons, then press a button for '+nxPadActions[k]+'.';nxPadRefreshBindings();nxPadUpdateUI(true);
            };
            const clear=document.createElement('button');clear.type='button';clear.className='aio-bind';clear.textContent='×';clear.title='Unassign '+nxPadActions[k];clear.setAttribute('aria-label',clear.title);clear.style.cssText='min-width:36px;min-height:44px;padding:4px;';
            clear.onclick=()=>{nxPadCancelLearn();nxPadAssign(k,-1);nxPadStatus=nxPadActions[k]+' unassigned.';nxPadUpdateUI(true);};
            r.append(label,e,clear);map.append(r);
        }
        section.append(map);
        const cancel=document.createElement('button');cancel.type='button';cancel.className='aio-bind';cancel.textContent='Cancel remapping';cancel.onclick=()=>{nxPadCancelLearn();nxPadStatus='Mapping cancelled.';nxPadUpdateUI(true);};section.append(cancel);
        const reset=document.createElement('button');reset.type='button';reset.className='aio-bind';reset.textContent='Reset controller to defaults';reset.onclick=()=>{
            nxPadCancelLearn();nxPadStop(nxPadState);cfg.nxGamepad={...nxPadDefaults};save();nxPadRefreshBindings();
            for(const [k,e] of Object.entries(inputs)){if(e.type==='checkbox')e.checked=!!nxPadDefaults[k];else e.value=nxPadDefaults[k];}
            nxPadStatus='Default buttons restored: LB = Spike, RB = Trap.';nxPadUpdateUI(true);
        };
        section.append(reset);
        const advanced=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Advanced / controller diagnostics';summary.style.cssText='padding:12px 0;cursor:pointer;';advanced.append(summary);section.append(advanced);
        for(const [k,label] of [['custom','Enable non-standard controller mapping'],['moveY','Invert movement Y'],['aimY','Invert aim Y'],['localAimSync','Sync local avatar with right stick']])toggle(advanced,k,label);
        const dead=document.createElement('input');dead.type='range';dead.dataset.nxPadPref='dead';dead.min='.10';dead.max='.65';dead.step='.01';dead.value=nxPadConfig().dead;dead.onchange=()=>nxPadSet('dead',Number(dead.value));inputs.dead=dead;row(advanced,'Stick dead zone',dead);
        const select=(k,label,min,max)=>{
            const e=document.createElement('select');e.dataset.nxPadPref=k;e.setAttribute('aria-label',label);
            for(let i=min;i<=max;i++){const o=document.createElement('option');o.value=i;o.textContent=String(i);e.append(o);}
            e.value=nxPadConfig()[k];e.onchange=()=>nxPadSet(k,Number(e.value));inputs[k]=e;row(advanced,label,e);
        };
        for(const [k,l] of [['mx','Move X axis'],['my','Move Y axis'],['ax','Aim X axis'],['ay','Aim Y axis']])select(k,l,0,15);
        select('slot','Build slot (3–12)',3,12);
        const offset=document.createElement('select');offset.dataset.nxPadPref='visualOffset';offset.setAttribute('aria-label','Visual aim correction');
        for(const n of [-180,-90,0,90,180]){const o=document.createElement('option');o.value=n;o.textContent=n+'°';offset.append(o);}
        offset.value=nxPadConfig().visualOffset;offset.onchange=()=>nxPadSet('visualOffset',Number(offset.value));inputs.visualOffset=offset;row(advanced,'Visual aim correction (only appearance)',offset);
        const raw=document.createElement('p');raw.id='nx-gamepad-raw';raw.style.cssText='font:12px/1.5 system-ui;overflow-wrap:anywhere;white-space:pre-wrap;';
        const diagnostic=document.createElement('p');diagnostic.id='nx-gamepad-visual';diagnostic.style.cssText='font:12px/1.5 system-ui;overflow-wrap:anywhere;';advanced.append(raw,diagnostic);
        status.textContent=nxPadStatus;raw.textContent=nxPadDevice;return section;
    }
    function nxPadUpdateUI(force=false){
        const now=performance.now();if(!force&&now-nxPadUIAt<250)return;nxPadUIAt=now;
        if(!force&&!nxPadMenuDiagnostics())return;
        setText(get('nx-gamepad-status'),nxPadStatus);
        setText(get('nx-gamepad-raw'),nxPadDevice+(nxPadRaw?'\n'+nxPadRaw:''));
        const visual=nxPadState?.visualAim;
        const deg=a=>Math.round(a*180/Math.PI)+'°';
        setText(get('nx-gamepad-visual'),'Local visual sync: '+(nxPadConfig().localAimSync?'ON':'OFF')+
            ' | Aim: '+(visual?deg(visual.angle):'idle')+' | Avatar draws: '+nxPadVisualStats.draws+
            (nxPadVisualStats.draws?' | Last: '+nxPadVisualStats.kind+' '+deg(nxPadVisualStats.lastNative)+' → '+deg(nxPadVisualStats.lastApplied)+' | Swing: '+deg(nxPadVisualStats.swing):''));
    }
    let nxPadTouchAt=-Infinity,nxPadTouchValue=false;
    function nxPadTouchCached(now){
        if(now-nxPadTouchAt>=1000){nxPadTouchValue=nxMobileIsTouch();nxPadTouchAt=now;}
        return nxPadTouchValue;
    }
    function nxPadAimStep(angle){return Math.round(angle/(Math.PI/360));}
    function nxPadCachedAim(v){
        const step=nxPadAimStep(v.angle);
        if(v.byteStep!==step||!v.encoded){v.byteStep=step;v.encoded=nxPadAimBytes(v.angle);}
        return v.encoded;
    }
    function nxPadNeedsPointer(s,v,now,sync){
        if(now-(s.nativeAimAt||0)<(sync?150:33))return false;
        if(!s.nativeAimPoint||s.rectWidth!==innerWidth||s.rectHeight!==innerHeight)return true;
        const delta=Math.abs(spinAngleDiff(v.angle,s.nativeAimAngle??Infinity));
        if(!Number.isFinite(delta)||delta>=(sync?Math.PI/90:Math.PI/360))return true;
        return !sync&&Math.abs(v.magnitude-(s.nativeAimMagnitude??0))>.02;
    }
    function nxPadOverlayAction(edge){
        return edge('shop')?'shop':edge('settings')?'settings':edge('menu')?'menu':null;
    }
    function nxPadOpenOverlay(s,b,action){
        nxPadStop(s,false);s.prev=b;
        // Resolve once before consuming the button sample; never query a
        // live edge again after updating s.prev.
        if(action==='shop')return nxPadToggleShop();
        if(action==='settings'){toggleSettings();return true;}
        if(action==='menu'){toggleMenu();return true;}
        return false;
    }
    function nxPadPoll(){
        const c=nxPadConfig(),now=performance.now();
        if(!nxPadForeground(document.hidden,nxPadTouchCached(now),document.hasFocus())||!c.enabled){nxPadStop(nxPadState);nxPadStatus=c.enabled?'Gamepad paused.':'Gamepad disabled.';nxPadUpdateUI();return;}
        let pads;try{pads=typeof navigator.getGamepads==='function'?navigator.getGamepads():null;}catch{}
        if(!pads){nxPadStop(nxPadState);nxPadStatus='Gamepad API unavailable in this browser.';nxPadUpdateUI();return;}
        let p=nxPadState&&pads[nxPadState.index];if(!p?.connected){p=null;for(let i=0;i<pads.length;i++)if(pads[i]?.connected){p=pads[i];break;}}
        if(!p){nxPadStop(nxPadState);nxPadState=null;if(nxPadMenuDiagnostics())setText(get('nx-gamepad-pressed'),'Pressed: none');nxPadDevice=nxPadRaw='';nxPadStatus='No controller detected. Press a button after connecting.';nxPadUpdateUI();return;}
        if(!nxPadState||nxPadState.index!==p.index||nxPadState.id!==p.id){nxPadStop(nxPadState);nxPadState={index:p.index,id:p.id,prev:{},armed:false,gameArmed:false,socket:ws,moveOwned:0,attackOwned:false,holdOwned:null,lastAim:null};}
        const s=nxPadState;
        if(s.socket!==ws||nxPadLife!==creatorLife){nxPadStop(s);nxPadReleaseShop();s.buildType=null;s.socket=ws;nxPadLife=creatorLife;}
        let pressed=[];
        if(nxPadLearn||(now-nxPadUIAt>=250&&nxPadMenuDiagnostics())){
            for(let i=0;i<p.buttons.length;i++){const b=p.buttons[i];if(b.pressed||b.value>=.55)pressed.push(i);}
            nxPadDevice=p.id+' | '+(p.mapping||'non-standard')+' | '+p.axes.length+' axes, '+p.buttons.length+' buttons';
            nxPadRaw='Axes: '+Array.from(p.axes).map((v,i)=>i+':'+Number(v).toFixed(2)).join('  ')+'\nButtons: '+(pressed.join(', ')||'none');
            setText(get('nx-gamepad-pressed'),'Pressed: '+(pressed.length?pressed.map(nxPadName).join(' + '):'none'));
        }
        if(nxPadLearn){
            nxPadStop(s);
            if(!nxPadLearn.el.isConnected||!visible(get('pop-settings'))||cfg.slateTab!=='gamepad'){nxPadCancelLearn();return;}
            if(!pressed.length)nxPadLearn.ready=true;
            else if(nxPadLearn.ready&&pressed.length===1){
                const {k}=nxPadLearn,id=pressed[0];nxPadLearn=null;
                nxPadAssign(k,id);nxPadStatus=nxPadActions[k]+' → '+nxPadName(id)+'. Saved.';
            }
            nxPadUpdateUI(true);return;
        }
        if(p.mapping!=='standard'&&!c.custom){nxPadStop(s);nxPadStatus='Non-standard controller: enable custom mapping and inspect the axes/buttons.';nxPadUpdateUI();return;}
        const [mx,my]=nxPadVector(p.axes[c.mx],(c.moveY?-1:1)*(p.axes[c.my]??0),c.dead);
        const [ax,ay]=nxPadVector(p.axes[c.ax],(c.aimY?-1:1)*(p.axes[c.ay]??0),c.dead);
        const b=nxPadButtons(p,c),neutral=!mx&&!my&&!ax&&!ay&&!nxPadActionKeys.some(k=>b[k]);
        if(!s.armed){nxPadNotice(s,p,c,false);if(!neutral){s.prev=b;nxPadStatus='Connected — release controls to activate.';nxPadUpdateUI();return;}s.armed=true;s.prev=b;}
        // Snapshot the previous sample before any handler mutates s.prev.
        const previous=s.prev,edge=k=>b[k]&&!previous[k];
        const dialog=document.querySelector('dialog[open]');
        const settings=visible(get('pop-settings'))&&visible(get('pop-ui'));
        const overlay=dialog||settings||visible(get('hat-menu'))||visible(get('clan-menu'))||visible(get('pop-ui'))||visible(get('homepage'))||blocked();
        const active=alive&&!overlay&&!capture&&ws?.readyState===1&&!automationBlocked();
        nxPadStatus='Connected — '+(active?'gameplay':'menus / paused')+(c.custom?' (custom mapping)':'');
        if(!active){
            nxPadNotice(s,p,c,false);nxPadHideHud();
            const was=s.armed;nxPadStop(s,false);s.armed=was;
            nxPadNavStyle();
            if(edge('shop')&&!dialog&&!settings&&!visible(get('clan-menu'))&&alive){nxPadToggleShop();}
            else if(editing()&&edge('secondary')){document.activeElement?.blur();}
            else if(dialog){if(edge('secondary')&&typeof dialog.close==='function'){dialog.close();nxPadClearNav();}else nxPadMenu(dialog,b,edge,mx,my,now);}
            else if(settings){if(edge('settings')||edge('secondary')){capture=null;toggleSettings();nxPadClearNav();}else nxPadMenu(get('pop-settings'),b,edge,mx,my,now);}
            else if(visible(get('hat-menu'))){if(edge('shop')||edge('secondary'))nxPadToggleShop();else nxPadMenu(get('hat-menu'),b,edge,mx,my,now);}
            else if(visible(get('clan-menu')))nxPadMenu(get('clan-menu'),b,edge,mx,my,now);
            else if(visible(get('pop-ui')))nxPadMenu(get('pop-ui'),b,edge,mx,my,now);
            else if(!visible(get('pop-progress-loss'))){
                if(edge('settings'))toggleSettings();
                else if((edge('menu')||edge('secondary'))&&alive&&opened)toggleMenu();
                else if(visible(get('homepage')))nxPadMenu(get('homepage'),b,edge,mx,my,now);
            }
            s.prev=b;nxPadUpdateUI();return;
        }
        if(!s.gameArmed){nxPadNotice(s,p,c,false);s.prev=b;if(!neutral){nxPadStatus='Connected — release controls to resume.';nxPadUpdateUI();return;}s.gameArmed=true;}
        if(nxPadNavRoot)nxPadClearNav();
        nxPadNotice(s,p,c,true);
        const overlayAction=nxPadOverlayAction(edge);
        if(overlayAction){nxPadOpenOverlay(s,b,overlayAction);nxPadUpdateUI();return;}
        const mask=nxPadMask(mx,my,b.up,b.down,b.left,b.right);
        if(mask&&(!s.moveOwned||mask!==s.moveOwned||movement!==mask&&now-(s.moveAt||0)>100)){
            if(nxPadSend(ws,6,mask)){s.moveOwned=mask;s.moveAt=now;}
        }else if(!mask&&s.moveOwned){nxPadSend(ws,15);s.moveOwned=0;}
        if(ax||ay){
            const angle=Math.atan2(ay,ax),magnitude=Math.min(1,Math.hypot(ax,ay));
            if(!s.visualAim){
                const prior=aim||serverAim;
                const nativeAngle=holdSpinMouse?spinMouseAngle(holdSpinMouse):prior?(prior[0]|prior[1]<<8)*spinTau/65535-Math.PI:angle;
                s.visualAim={base:nativeAngle,angle,started:now,offset:c.visualOffset*Math.PI/180};
            }else s.visualAim.angle=angle;
            s.visualAim.magnitude=magnitude;s.visualAim.active=true;
        }else if(s.visualAim)s.visualAim.active=false;
        if(s.visualAim){
            const v=s.visualAim,a=nxPadCachedAim(v),val=a[0]|a[1]<<8;
            // Local drawing uses the full analog angle; synthetic pointer
            // events are only occasional support for the native renderer.
            if(nxPadNeedsPointer(s,v,now,c.localAimSync)){
                if(nxPadNativeAim(s,v.angle,v.magnitude)){s.nativeAimAngle=v.angle;s.nativeAimMagnitude=v.magnitude;}
                s.nativeAimAt=now;
            }
            const mismatch=!aim||aim[0]!==a[0]||aim[1]!==a[1];
            if((s.lastAim!==val&&now-(s.aimSentAt||0)>=25||mismatch&&now-(s.aimSentAt||0)>=120)&&nxPadSend(ws,13,...a)){s.lastAim=val;s.aimSentAt=now;}
        }
        const direction=s.visualAim?nxPadCachedAim(s.visualAim):aim||serverAim;
        const selecting=edge('spike')||edge('trap')||edge('heal');
        if(selecting)nxPadSelectBuild(s,edge('spike')?'spike':edge('trap')?'trap':'food',b.attack);
        else{
            if(edge('primary')&&nxPadSend(ws,0,0))s.buildType=null;
            if(edge('secondary')&&nxPadSend(ws,0,1))s.buildType=null;
            if(edge('build')&&nxPadSend(ws,0,c.slot))s.buildType=null;
        }
        if(!b.attack)s.attackWaitRelease=false;
        if((b.attack&&!s.attackWaitRelease&&!selecting)||s.attackOwned||autoAttacking)nxPadLastAttackAt=now;
        if(b.attack&&!selecting&&!s.attackWaitRelease&&!s.attackOwned&&direction&&!attacking&&!creatorPending){
            if(nxPadSend(ws,19,...direction))s.attackOwned=true;
        }else if(!b.attack&&s.attackOwned){nxPadSend(ws,18);s.attackOwned=false;}
        if(edge('mill'))toggleMill();
        if(edge('auto')&&!s.buildType&&!selecting)nxPadSend(ws,23,autoAttacking?0:1);
        nxPadHold(s,b,edge,now);
        s.prev=b;nxPadUpdateUI();
    }
    function nxPadForeground(hidden,touch,focused){
        // Mobile browsers can report a visible game page as unfocused even
        // after switching back from another app. Visibility is authoritative
        // on touch devices; desktop still requires window focus.
        return !hidden&&(touch||focused);
    }
    function nxPadSchedule(poll,release,report){
        let timer=null,raf=null,epoch=0,running=false;
        const cancel=()=>{
            epoch++;
            if(timer!==null){clearTimeout(timer);timer=null;}
            if(raf!==null){cancelAnimationFrame(raf);raf=null;}
        };
        function queue(delay){
            cancel();
            const e=epoch;
            timer=setTimeout(()=>{
                timer=null;if(e!==epoch)return;
                if(!document.hidden&&typeof requestAnimationFrame==='function'){
                    raf=requestAnimationFrame(()=>{raf=null;if(e===epoch)run();});
                }else run();
            },delay);
        }
        function run(){
            if(running)return;running=true;
            try{poll();}catch(e){try{release();}finally{report(e);}}
            finally{running=false;queue(document.hidden?500:nxPadState?20:150);}
        }
        const pause=()=>{cancel();release();queue(500);};
        const resume=()=>{cancel();if(document.hidden){release();queue(500);}else queue(0);};
        return {pause,resume};
    }
    function nxPadInit(){
        if(typeof navigator.getGamepads!=='function'){nxPadStatus='Gamepad API unavailable in this browser.';return;}
        const release=()=>nxPadStop(nxPadState);
        const driver=nxPadSchedule(nxPadPoll,release,e=>{nxPadStatus='Gamepad input error — '+String(e.message||e);nxPadUpdateUI(true);});
        const wake=()=>driver.resume(),sleep=()=>driver.pause();
        window.addEventListener('blur',sleep);
        window.addEventListener('focus',wake);
        window.addEventListener('pagehide',sleep);
        window.addEventListener('pageshow',wake);
        document.addEventListener('visibilitychange',()=>document.hidden?sleep():wake());
        window.addEventListener('gamepadconnected',wake);
        for(const type of ['pointerup','touchend','mouseup','click'])window.addEventListener(type,nxPadRememberShopGesture,{capture:true,passive:true});
        window.addEventListener('gamepaddisconnected',e=>{if(nxPadState?.index===e.gamepad.index){release();nxPadState=null;}wake();});
        window.addEventListener('keydown',e=>{if(e.isTrusted&&!e.repeat&&nxPadState?.armed&&!editing()){if(/^Digit[12]$/.test(e.code))nxPadState.buildType=null;release();}},true);
        window.addEventListener('pointerdown',e=>{if(e.isTrusted&&nxPadState?.armed&&e.target?.closest?.('#game-canvas'))release();},true);
        // Real mouse/touch aim takes ownership back without affecting movement.
        const manualAim=e=>{
            if(!e.isTrusted||!nxPadState?.visualAim)return;
            if(e.type==='touchmove'||e.pointerType==='touch'||e.target?.closest?.('#game-canvas')){
                nxPadState.visualAim=null;nxPadState.lastAim=null;nxPadState.nativeAimPoint=null;
            }
        };
        window.addEventListener('pointermove',manualAim,{capture:true,passive:true});
        window.addEventListener('mousemove',manualAim,{capture:true,passive:true});
        window.addEventListener('touchmove',manualAim,{capture:true,passive:true});
        nxPadNavStyle();driver.resume();
    }

    nxPadInit();
    nxMobileInit();
    setupCanvasTheme();
    installLocalSpinRenderer();
    nxSkidInit();
    void nxHudInitial();
    setInterval(nxNoticePoll,5000);
    window.addEventListener('focus',nxNoticePoll);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void nxNoticePoll();});
    window.addEventListener('load',nxNoticePoll,{once:true});
    // Refresh only the visual overlay between packets; placement remains tick-driven.
    setInterval(()=>{upgradeRespawnTick();upgradeReplay();if(millJob&&!canMill())cancelMill(!manualSelection);if(!document.hidden){updateHudVisibility();upgradeHudTick();renderPlayerArrow();setupHomeTheme();syncServerLock();}},100);
    setInterval(()=>{if(!document.hidden){applyPreferredServer();renderServerList();refreshServerDirectory();setupHatShop();nxLanguageAttach();}},500);
    setInterval(peerTick,200);
    setInterval(secretValidate,300000);
    setInterval(()=>{if(secretAuthorized)void secretLoadModule();},30000);
    setInterval(()=>{if(secretModuleStaged)secretApplyStaged();},500);
    if(document.readyState==='complete')secretValidate();else window.addEventListener('load',secretValidate,{once:true});
    setInterval(autoBuyHatTick,100);
    if(document.readyState==='complete') initialize(); else window.addEventListener('load',initialize,{once:true});
})();
