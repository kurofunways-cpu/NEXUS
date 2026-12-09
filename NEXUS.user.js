// ==UserScript==
// @name         Sploop.io All-in-One
// @namespace    sploop.local.aio
// @version      3.9.112
// @description  Menu in-game, collapsible settings, saved keybinds and Auto PowerMill
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @grant        none
// @updateURL    https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.meta.js
// @downloadURL  https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js
// @run-at       document-start
// ==/UserScript==
(() => {
    'use strict';
    const NX_VERSION='3.9.112';
    const KEY = 'SploopAIO.v3';
    const POWERMILL = 19, SPREAD = 80 * Math.PI / 180;
    const get = id => document.getElementById(id);
    function read(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
    const stored = read(KEY);
    const cfg = {
        rememberUpgrades:false, upgradeProfiles:{}, autoPowerMill: false, pauseForPlayers: true, showPlayerArrow: true, serverLock: true, homeTheme: true, gameTheme: true, hatShopTransparent: false, autoBuyHats: false, winterHatSkin: 'original', hatSkinFavorites:[], hatSkinSource:'all', cleanMenu: true, topNavigation: true, nexusPeers:true, nexusRelay:'', nexusPublicConsent:false, nexusBackground:false, nexusDefaultOffered:false, showLogo: false, showExtras: false, liveServers: true, preferFrankfurt: true, preferredServerMode:'sandbox', preferredServerRegion:'EU', slateTab: 'automation', menuKey: 'KeyP', millKey: 'KeyM', settingsKey: 'Escape',
        ...JSON.parse(JSON.stringify(stored)), collapsed: {...(stored.collapsed||{})},
        native: stored.native || read('SploopSavedSettings')
    };
    // Default both switches on after the first explicit sharing decision.
    // Existing choices, including an explicit opt-out, take precedence.
    if(stored.nexusDefaultOffered===undefined&&Object.prototype.hasOwnProperty.call(stored,'nexusPeers'))cfg.nexusDefaultOffered=true;
    if(cfg.nexusPublicConsent!==true)cfg.nexusPeers=false;
    delete cfg.nexusRoom;
    delete cfg.winterHatForOthers;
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
    let peerRetryAt=0, peerLastSent=0, peerStatus='Disabled',peerRelayGear=false;
    let peerRoomTag='', peerSent=0, peerReceived=0, peerAccepted=0, peerRoomCount=null, peerLastAck=0;
    const nexusPeers=new Map(), nexusArrows=new Map();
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
    function peerRealHatName(id){
        if(id===0)return 'No Hat';
        if(id>=1&&id<=11)return HAT_BUY_CATALOG[id-1][0];
        const session=ws&&hatSessions.get(ws),winter=session&&confirmedWinterHatId(session,hatBuyList(get('hat_menu_content')));
        if(winter!==null&&winter!==undefined&&id===winter)return 'Winter Hat';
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
    function clearPeerArrows(){
        for(const a of nexusArrows.values())a.remove();
        nexusArrows.clear();clearPeerHatList();
    }
    function disconnectPeers(){
        peerEpoch++;peerConnectPending=false;
        const s=peerSocket;peerSocket=null;peerKey='';peerLastSent=0;peerRelayGear=false;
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
            peerRelayGear=m.gearSkins===1;
            if(Number.isInteger(m.count)&&m.count>=1&&m.count<=64&&Number.isInteger(m.accepted)&&m.accepted>=0){peerRoomCount=m.count;peerAccepted=m.accepted;peerLastAck=now;}
            return;
        }
        if(typeof m.id!=='string'||!/^[a-f0-9-]{36}$/i.test(m.id))return;
        if(m.t==='leave'){nexusPeers.delete(m.id);return;}
        if(m.t!=='position'||!validPeerPosition(m.x,m.y))return;
        if(nexusPeers.size>=64&&!nexusPeers.has(m.id))return;
        nexusPeers.set(m.id,{x:m.x,y:m.y,at:now,gameId:validGamePlayerId(m.gameId)?m.gameId:null,hatSkin:validWinterSkin(m.hatSkin)?m.hatSkin:'original',gear:validatedPeerGear(m.gear)});peerReceived++;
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
            peerSocket=s;peerRelayGear=false;peerStatus='Connecting…';
            s.addEventListener('open',()=>{if(peerSocket===s){peerStatus='Connected';peerLastSent=-Infinity;publishPeerPosition(performance.now());}});
            s.addEventListener('message',e=>{if(peerSocket===s&&peerConfig()){acceptPeerMessage(e.data,performance.now());if(!document.hidden){renderNexusArrows(performance.now());renderPlayerArrow();}}});
            s.addEventListener('close',()=>{if(peerSocket===s){peerSocket=null;peerRelayGear=false;nexusPeers.clear();clearPeerArrows();peerRetryAt=performance.now()+5000;peerStatus='Disconnected · retrying';}});
            s.addEventListener('error',()=>{if(peerSocket===s){peerStatus='Connection failed';try{s.close();}catch{}}});
        }catch{if(epoch===peerEpoch){peerStatus='Connection failed';peerRetryAt=performance.now()+5000;}}
        finally{if(epoch===peerEpoch)peerConnectPending=false;}
    }
    function renderNexusArrows(now){
        for(const [id,p] of nexusPeers)if(now-p.at>3500)nexusPeers.delete(id);
        renderPeerHatList(now);
        if(blocked()||!peerConfig()||!document.body||automationBlocked()){clearPeerArrows();return;}
        const active=new Set(),positions=[];
        const matches=matchNexusPlayers(playerDirections,nexusPeers,now,myId);
        for(const [id,p] of nexusPeers){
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
        if(!peerConfig()||peerSocket?.readyState!==1||now-peerLastSent<500||peerSocket.bufferedAmount>=4096)return;
        try{originalSend.call(peerSocket,JSON.stringify({t:'position',x:ownPosition.x,y:ownPosition.y,...(validGamePlayerId(myId)?{gameId:myId}:{}),hatSkin:validWinterSkin(selectedWinterSkin().id)?selectedWinterSkin().id:'original',...(peerRelayGear?{gear:ownPeerGear()}: {})}));peerLastSent=now;peerSent++;}catch{}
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
        setText(get('aio-peer-status'),peerStatus+(peerSocket?.readyState===1?' · '+nexusPeers.size+' peers · '+(peerRelayGear?'Gear skins synced':'Gear skins: relay update needed')+(!publishedRelay?' (saved relay)':''):''));
        const ackFresh=peerRoomCount!==null&&now-peerLastAck<15000;
        setText(get('aio-peer-detail'),peerSocket?.readyState===1?'Room '+peerRoomTag+' · TX '+peerSent+' · RX '+peerReceived+(ackFresh?' · Relay accepted '+peerAccepted+' · Room users '+peerRoomCount:' · Awaiting relay status'):'');
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPeerArrows();if(!cfg.nexusBackground)disconnectPeers();}else peerTick();});

    // Remember legal upgrade choices, scoped to the current game mode.
    // Protocol: server JSON [14, options], client binary [14, item], server clear 34.
    let upgradeOffer=null,upgradePending=null,upgradeMode=null,upgradeHudAnchor=null,upgradeHudButton=null,upgradeRespawn=null,upgradeRespawnObserver=null;
    function upgradeReset(){upgradeOffer=null;upgradePending=null;upgradeMode=null;upgradeHudAnchor=null;upgradeClearRespawn();}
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
    function upgradeChosen(id){
        if(!alive||!upgradeOffer||!upgradeOffer.items.includes(id))return;
        upgradePending={key:upgradeOffer.key,id};
        upgradeOffer.sent=true;
    }
    function upgradeReceive(items){
        if(!alive)return;
        const key=upgradeKey(items);if(key===null)return;
        if(upgradeOffer?.key===key)return;
        // A new server offer replaces the old one; never guess a choice.
        upgradePending=null;
        upgradeOffer={key,items:[...new Set(items)],sent:false,readyAt:performance.now()+60};
        setTimeout(upgradeReplay,60);
    }
    function upgradeReplay(){
        const offer=upgradeOffer,profile=upgradeProfile();
        if(!cfg.rememberUpgrades||automationBlocked()||!offer||offer.sent||upgradePending||!profile||
            creatorPending||millJob||ws.bufferedAmount>=2048||performance.now()<offer.readyAt)return;
        const id=profile[offer.key];
        if(!Number.isInteger(id)||!offer.items.includes(id))return;
        upgradeChosen(id);
        try{send(14,id);}catch{upgradePending=null;offer.sent=false;}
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
            b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();cfg.rememberUpgrades=!cfg.rememberUpgrades;save();upgradeHudTick();upgradeReplay();});
            document.body.append(b);upgradeHudButton=b;
        }
        const b=upgradeHudButton;
        if(!alive||!hudPlaying||opened){b.style.display='none';return;}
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
                rememberPeerPlayerNames(socket,m);
                if (m[0] === 35 && Array.isArray(m[4])) {
                    const spawn=Number(m[1]);
                    if(socket===ws&&alive&&myId===spawn){switchStats.duplicateSpawn++;return;}
                    if(info)nxActiveSerial=Math.max(nxActiveSerial,info.serial);
                    ws = socket; resetLife(); alive = true; preferredDone=true; myId = Number(m[1]);ownSpawnNickname=String(get('nickname')?.value||'').trim();creatorMode=currentMode();
                    serverPlayPendingUntil=0;if(serverListPanel)serverListPanel.hidden=true;
                    upgradeMode=currentMode();startHatSession(socket,upgradeMode);
                    if(cfg.autoBuyHats)queueMicrotask(autoBuyHatTick);
                    inventory = m[4].slice(); power = inventory.includes(POWERMILL); opened = false; syncUI();
                } else if (socket === ws && m[0] === 15) {
                    nxSkidPingPacket(m);
                } else if (socket === ws && m[0] === 14) {
                    upgradeReceive(m[1]);
                } else if (socket === ws && m[0] === 19) {
                    const mode=upgradeMode,server=get('server-select')?.value,wasAlive=alive;
                    endHatLife(socket);resetLife(); opened = false; serverPlayPendingUntil=0;syncUI();
                    if(wasAlive)upgradeQueueRespawn(socket,mode,server);
                }
                return;
            }
            const p=bytes(data);if(!p)return;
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
        socket.addEventListener('close', () => { hatSessions.delete(socket); if (socket === ws) { resetLife(); ws = null; opened = false;serverPlayPendingUntil=0;syncUI(); } });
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
            const pos = { globalId:p[i+1], x: p[i+4] | (p[i+5] << 8), y: p[i+6] | (p[i+7] << 8), item: p[i+10], hat: p[i+11], angle: p[i+9], health: p[i+13]*100/255, clown:!!(p[i+8]&128) };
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
            directions.push({ id, globalId:pos.globalId, x:pos.x, y:pos.y, angle: Math.atan2(dy,dx), distance: Math.hypot(dx,dy), item:pos.item,hat:pos.hat });
        }
        directions.sort((a,b)=>a.distance-b.distance || a.id-b.id);
        return { count: others.size, directions, globalId:own.globalId, item: own.item, hat:own.hat, angle: own.angle, x:own.x, y:own.y, health:own.health,clown:own.clown };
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
        const matches=peerConfig()?matchNexusPlayers(playerDirections,nexusPeers,performance.now(),myId):new Map();
        const yellowIds=new Set([...matches.values()].map(t=>t.id));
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
            lastPlayerTick=now; ownPosition=scan&&validPeerPosition(scan.x,scan.y)?{x:scan.x,y:scan.y,hat:scan.hat,globalId:scan.globalId}:null; heldItem=scan?.item ?? null; serverAim=scan ? [scan.angle,scan.angle] : null; snapshot++;
            if(scan&&secretAuthorized)creatorTimingPacket(now,document.hidden);else creatorTimingLast=null;
            updateMillTravel(now);observeManual(now);settleMill(now);
            creatorClown=!!scan?.clown;
            if(!scan||scan.directions.some(p=>p.distance<=250))secretModuleQuietSince=null;
            else if(secretModuleQuietSince===null)secretModuleQuietSince=now;
            secretApplyStaged();
            const finishingFood=creatorPending;
            if(finishingFood&&!finishingFood.manual)creatorRuntimePacket(finishingFood,scan,now);
            if(!finishingFood)creatorFrame(scan,now);
            holdOneAdvance(now);publishPeerPosition(now);
            upgradeReplay();
            if(document.hidden&&now-backgroundServiceAt>=250){backgroundServiceAt=now;if(cfg.autoBuyHats)autoBuyHatTick(now);if(cfg.nexusPeers&&cfg.nexusBackground)peerTick();}
            if(!document.hidden){recordWinterPositions(now);renderNexusArrows(now);renderPlayerArrow();syncUI();}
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
        const result = originalSend.call(this,data);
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
            if (p[0] === 13 && p.length === 3) aim = [p[1],p[2]];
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
        return secretAuthorized && cfg.autoPowerMill && alive && power && !nxPadState?.buildType && !holdOneDown && !foodKeyDown && !isFoodItem(heldItem) && !automationBlocked() && !playersBlocked() &&
            !attacking && !autoAttacking && !manualSelection && heldItem!==null &&
            heldItem!==POWERMILL && !restorePending && !restoreFault && !batchPending &&
            performance.now()>=manualUntil && performance.now()>=retryAt && effectiveMillCount()<MILL_LIMIT &&
            performance.now()-lastPlayerTick<=1000 && ws?.readyState===1 && ws.bufferedAmount<2048 && !!movement;
    }
    function autoMill() {
        if(creatorPending||!canMill()||millJob||lastPlacedSnapshot===snapshot)return;
        const x=Number(!!(movement&8))-Number(!!(movement&4));
        const y=Number(!!(movement&2))-Number(!!(movement&1));
        if(!x&&!y)return;
        const now=performance.now();
        if(!ownPosition||!millTravel||now-millTravel.at>250||now-millResourceAt>10000)return;
        // No minimum distance: try again on the next distinct position.
        // Identical coordinates and duplicate snapshots cannot trigger a batch.
        if(millLastTry&&ownPosition.x===millLastTry.x&&ownPosition.y===millLastTry.y)return;
        const available=millAvailable(wood,stone,effectiveMillCount());
        if(available<1||!(aim||serverAim))return;
        const restore=heldItem, originalAim=(aim||serverAim).slice();
        if(!Number.isInteger(restore)||restore<0||restore>254)return;
        lastPlacedSnapshot=snapshot;lastAttemptMove=movement;
        const startedAt=performance.now();
        millLastTry={x:ownPosition.x,y:ownPosition.y};
        batchPending={at:startedAt,wood,stone,count:millCount,baseEstimate:effectiveMillCount(),attempts:available,manual:false,resourceConfirmed:0,countConfirmed:0,lastAck:startedAt};
        const back=Math.atan2(-millTravel.dy,-millTravel.dx);
        millJob={restore,aim:originalAim};
        try{
            send(18);
            for(const offset of [0,-SPREAD,SPREAD].slice(0,available)){
                const target=back+offset,angle=Math.atan2(Math.sin(target),Math.cos(target));
                const a=Math.round(65535*(angle+Math.PI)/(2*Math.PI));
                // No timer or snapshot wait with the construction selected.
                send(2,POWERMILL);
                try{send(19,a&255,(a>>8)&255);}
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
    const WINTER_HAT_SKINS=Object.freeze([{"id":"original","label":"Original","src":"data:image/webp;base64,UklGRooDAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSAIBAAARL6CgbRsWF9LfIiLAjwM3kiQ5ypzAP+kjfbk+av1T8//HcDvdAx+I6P8EyA9nTpdFP43HWb8Lh3kl8Cpdz2nbREl7JE5uoW5qzpD4vueM0aSxIAw2jZmXxhZ6IKodcsY0BypCD8iEBeSMRURmSDNkdJuxHKgUL4AtoQQehN50uS0+lVJPli0nWM6c+He9V8wtW0ou1spNFkbMTBNDe9ODEkyyMKJtZARbtRBONhndHoQeOBNKoHKTBSuQEcuRCcuArcJRwAkLQKV4D5wJBfDAjuJ0FHQAYibwCHSCD6bYCPGRiPt9I9TUSdjnxIZWJXKazCtB+I+VwkFeqrEV17qW/wRWUDggYgIAALAOAJ0BKkAAQAA/EXyzU6wnpKKoG/wBgCIJZwDTZr4IcVW46KcfKp27Td4pwqoI23mrm6GpoxfrbDhqWKwfEXknRUZPxvd7A68Q2ylF8u24kbvwOIKYlIOgUlk33jUDpXIcMbm4iO+2aLbk4hV10Y+jBCCiDA3RAu9BOo6jAAD++2mtW9JQq0KDZSpOon9Tp5il61RLLkYF7V134AcOB5ycdVnR6E2HRUVvPDlp2HhVlq0I8lXmOMFsywv7YPZkYEbYMM1v3OtbSU3qbrIk3KCHhgto4yZayjz3W+SOFh1gc82WXByjajmfjohuuty09+NAAIHFvm7K9Nvpf/VbabepZQw4VmQpnpqTq6m21BBDrJzXoc+wirSj/PktYarqXYsOv1uvFssGufdAmw9HRiSrMSbaxw/6TIS0wne9wMhxE+CHaHGbZTUNM/hqwVCBixyUID2rezJIYGXJni68K4rghipEncPLcqSM4JmzbIYu7HxyEyDrK2xMiQoT5ZFcpKk6aVSROIuW9EOQxC9V6ppwZNhDHwFfQf3pAfwa8cN70MbsGwI3VMP9PaVmGHL3LmU5gZvj39cHOV6NmRlWLqAvBLrrVHw1S5sUbLHCCxhEOfmDpg4SZ8FbuoRGBwJm5DDwv58na0520LG+AmLwd1q87TKXvT27gItgdEH2zBMc20vip8vgEjnOeRkQIAuJAP64cvq7da51t9zERHTpAbAs8rHjUSvhMiKxS1HHoIGsabU0QnbTWoxjmCkb2jdSmwmx4XRl06ce1TBeCmRPau5BAhEl/BlvV4f9CcMBslp+AAA="},{"id":"arctic","label":"Arctic Deluxe","src":"data:image/webp;base64,UklGRrQFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSH4BAAARL6CgbRsWF9LfIiKgZwM5rm3XbXUpcQAUAvV0EPb+sadhcwASeec/mFj0Ofd96oj+T4D8a8NT9e4Mxa6qWp2dpm+zmYcezkZCP0pGig46G/vIbCLo6GriPJRMlKH8ZiFtQ1VETi+tX5R9SJfrTX87Rhs7dvHbwTqmqtYJ1TC/qzn1oJ2wgjZCdZhCUI8JjIyRRlCHKQyPCZ2wYuRByCBpuIracRml+BUUCR5UCA604bKAG66iOk4d5BTUWF8YEyJoZcyfBReV6j8r/mxsr6T1s6YvY13JAGWnv17+87q5Zm4zV8xFc9JJCfAwdzYXSStA7O0cjzibk2YuUmaIbIwJUxgOc2YINjAcRjrBg3ZCAhVCBQWCgs7WQidUzEOJGdMZCXJW5grZKDOkUxwiKDMJMlImyJmRBFoYs7Uslu5dswOdx+rzXXVhEXQcy7J8L8/XfRJiGFvFYhvyJrah2cR5yJmQPpDEZhnwRqQdVLEaD2YzcnnzI4ZPL61f8l8NVlA4IBAEAADwFgCdASpgAGAAPxF0sVEsJqSirxeK8YAiCWMAzwdf0+T0/2G/ZW6GXVpsGgVKP4DRhNjrcVBPJ9Wq5XHEn6Cn8Pm2XBabHu6thZIwKjbKGnXHpw513OHassS/e7QDQqxb42UpqdgzPgtPOfQSdyUssnQ5NBwNWatkhWsVXt3yd8Acu9hrWiARBpjoUy3OUpVzYN9WDI5zQ1qOjbr2LPs9gLzR+y4CsGSh4vla9SOKKWeyPQNGQXQGBaq6+bGKXUAA/vz/ANvHxjcCmKNU/ngv8x3OG/j+20aRcnko/npuJSBTFHLfvhPKG7LQ93fMuDOa04Kl7z6AWDVLeAnbYJh5XnhxtANBNDMN47L3K7rGDqW2tuo0rnl4SaF8U6lPjMiOYoEp7wanc0ya9EaKQ94BEmTuBbKqzz+3aYHKKW0GAMaHrWx3lZDV+TkUcq+QWpbDUM0WWfZnVPntQ6dRXuhFCENGhKmCa4V+iQsLbjRwl1NzHw7e8K6NPvl2NA/vRZnrQScVbU3QlIqP+H91B63qPSuiZhMw7g8pNQ5xEADQsWZr8PzmOMhJXJovILOh5bocxFrC6/A0QNNV3QUgIV2w2SEnroXXO9ucR5oTl4CqhNgk6Lb6qNBpnIthZ9QrMk5E2I83zkYhgnfyBTlsqKgjh0HfHAN1UTKIq68o1IID+RplX6wfZRX9/cfPHUuk1V4L/iM1hMwnuZ2fSQ3glPA/xYpfWxfgtBOtQiHrZ6DV2x/APaDmSz973p1y6LQilYRq1RAgY7IFbbCIHpLZcC1j2nQjIETagD1oDDMFNaQXTrSwqdR0yHJw19jzOtWUMTudtN5Su6prTTPEveiRIZawNpw4gBqPzUK02iXMtlZ6hlE5NOZqKuO8+q9OKyorxEV7m+Qx4ELHVGbnAcRrvdJUJU/mEOHQ8ZX3PkaqRk6Jay35KLZMSUK3Q5S5y8RYSjdAOkRivutxhtMmFn4mbH+NIAr7UlVq2sEdfe8uUtVoE8njpdBO/Ye25YuhSNG/54IwNkxqwiQZjJGAcyc2hD13lCcNWbYPtL+Ht9OIjN68S1VBKKc9fLSmVpHD8h0ANscHWpTasFyKphkEkgCLsAvZQoawrvvLh3a5J9fDO6/MgM/0NY88PfwhyklbDYI3oUrKUfGvNv2+rzG2S1A3OFilLiM+F9NP6Zw+wpz8gQHEMKlm9AqSZfz5212BKnzK2EWlNvCprlLEys6FEUpsBWvim+AXO/VykMNCpgY/pkqdiWYBpFEAGM2cP8OrLemYifpYY/ZBYCxYUkuru3vfyv7s7VK70ucvnPJWF218Kw43yOt5OZ1j5Z8gFtGxWBvAPS/3oSbXAl/qYYEOHXqu5dJk3tdUlkJdC1slnmFBI6gAAA=="},{"id":"explorer","label":"Cozy Explorer","src":"data:image/webp;base64,UklGRsYFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSIABAAARL6AgABk2J40A7C8iAqF5QpJt7W3b/CDkOVQ4V+McOibmblhA+/e/GFHI9/1p04j+T4D86z66rgdLUZ+PdkLfUG+m6HYy01+oF5Hz9UCL+noWOXfV1ZHqQBJpqqrJcfqAurNuJkrQ0als6XpzuDi06mCyMe5hH7DZXJ6saZ6s6QKKBJ0wZ0bCBIZOEGmMN8wHY8EERsJINRcICygSZlAleExQfBZsJHhQwZ0E3HAzKCg+gSJBQR+MCVMYHtMYO8TnkTIjalbmgmhKTYhuLZAyoKq1RlL3a92c/nN0c81cNfdh7swSYONkRDR35iREMCeflAUinTFjGmOHqQyPKYwJ80HIgo2EBAqEGSQNd0IVnJ5AZ4I6jDTCDlQICyZ0QsYUZWK6tbMyM6RQEqRSdpBOcYigzJMgz4xFoJHhjOWjGPMCPsPugg5DP/3V+1XwfcSFa9u4C7MOZBE5Py1C/RhYREQ+VZPjhAH/JJeDsOuLJFbDC29GHhtHMfzouh7k/xZWUDggIAQAANAXAJ0BKmAAYAA/EWqtUKwlpCKwGquJgCIJYwDMyNzv/t7Xv18vgm46O5+XPpm2ht480UXPojBZv8b/hZOueI4ApzWgaAaMuF5yp0RHWZ7obJAW8Obs+GLIrWcgjJ9xbnk6Ld2mgoZutaLLau8dqRE/UGYYbFM5kfOYUQodsB0V2YxYRyZfEOXPRaOEAINOcpVegz4ytYHtOvkuzriqSLSCgT65Y1dm/9YqwtzC3KQdl1SCspoqRbg5UOVApkYSbfdgftIrFEAA/vnQcX6Alg9Vqz7hn1FP82TNKWbGEONo5ghJabePdD3lxGg3uHoQOEDskfwFen6QvVzkkuqOEIKhGCIo3WcExXvl6UN5ZzbC+0kpeYXz3yR9jraVDv72ZhBz49R9Nli2O0mmDuZF1hSUaX4nmh64BQodG19PquoRbORrwIx6yhFxEg7Q/ofY47UnKjULgKx2gbsp8LpN1Yn0eJ03YGXc+do4A7/kr5WUXYyXTc7FQkW/3Omap2DxcfO5664PaEGrWjy7W2YeROHlbztOnqCpTUNnYTqoiumP9QBKxnTNqxRKeLACZ993vi+0Ti6z/LZ/FS6FCvuNcIWIdQdASJTTYivqCn4ajHdsFg3ZNTJ+Wf3C9Sji9AZeMeXT+BhGRKSdfYZ37kFm9pA1UGjOKWl1TN1CRmtcmWbv+wX06yHtt02i8ODM93VFMM4jkl9DtqvRDO9aFK45sNjUrVhM0K56uxD49Z/lujv4xxTqN1xmwcy/3v71Fp7QXI7kcODcGqK3K2ahbsIgA+5cExE4izmWvRDkTCEW67+25hn2I4e8JoKGpeD3XSUlKP3mrpDvsVrtqEas6mByMbDn7SibITw1WQcigfKRLrtJQDFkOpasKciZ4HLKCDaeweBNvBq3yYEfqHPAgEJIP1PUP+bAL17S9H+1SB1uisS0sXsjhQr95x3UYav10LRS6VSTwK7Gh5WpY5bMmZkTD0HnDYxK0mpDVc6+r6Al60WUu1GnLHSsjApPnLZZzeC5Ts1QdYVEuU0mLId0wNPdbGeBIDkCO+quQ0NWAq4rwTrjk7SsnTvMEaUpkY5P+PBxHtBkLAB+WvOijbXUr5mzQuvm1p4bGp9yyx0C3iwdvRXfwGuPuO2xGIARqrmscFIXetJMHU+HTjVMF5wgBDrDmHUIAm+Ds+sbXhHsC6jVyEHPY4lSy1XqK5Bne/Z3W87ffxRoesQOiEr9st3jOC5523uceS7vDhpx6LhmtG4RFSb0Sbb4YB7nPOlyOctAlOYh1Guj9goZxsmxRzTn7jSpxwqLSsesGF8JIDt/6BW8MhzfiqCd2bq/4ECkATCw9ygKjwMYfDONXUlQ57Ehk/8jRIAeTK/Jjgo6JuwU8FfGQzmQFEwIJBRBjDNDPKzDbFQAAA=="},{"id":"festive","label":"Festive","src":"data:image/webp;base64,UklGRlYGAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSIoBAAARL6CgbRs2VTwFcLeICFB9Qq5t220bPYBUD4tWH9kr9hG9Ee7/fwzTfc+eqSP6PwHyb3/j29YTwNpKuHxu6woAjY1QMH3X+hp5Yq5T2b3x6US2mO01ThUAOklWQsUwOsxvFTLG44INL4Cs8GSteIXlaQHkXuinZdeRlvezzJ0rEB0vL+tkW29eDCF2srseHK0QgFsFelOj3lzPyjwcSUkBnvPQ6DlbjciRqgDPeWo0nFCtydOcZJ5nJZ5jVV5DOoHfkpLChlQUelJVuHO2UIych7mkAUcILqt4wuNejCXoNsu22VqBcrusmsNfs/r3VHPFXDb3MLfVapdJNZfNncxJ0WkYJ3NSVDwlqzhKMvfQiELdatw5QaPnSFHYkJJCSzopNCRR8KSTQsMJVWHFSVDcUEK19oDmipJVGkpVcYwAzbswtyoN5aTRibFeDMWBN3R0L8ROyNtZ++sH+FzXIvLlhB1mOZHgRL3MiGIzzeiNnGa0RqROOSuPiV7MljFvZ1sHnRjevhE7+c8GVlA4IKYEAAAwGACdASpgAGAAPxF0rlCsJyQisPea0YAiCWIA00GVrzu7OZAixvtr6pR6q47WPt5PonzsXx/HOcmJqQ1lPaN2e4myKWVsXL4vmgAzRc2Z7n4NlC++zC5jNhR/xLHFElKArF+mQ63x+9dGpZn1ejukqe/8PQm7d/xNVnaF6Hiklt7LAFUdydRA4az7KoCq4G4T1qWipVjXMuDt21tjXwS8LYVbKbst+d8IwUD4A6ujuMfeiULPcA6or792JHn5lmpfdciwGhpkwnUAAP750O6WJzI+XEp9CFz63DGO/ePr6dc9c0T2CRvZoSnT1NTAVKvWCJiRcEVCW2gLV56GXXgs8swIzkesICM5BaxbM6M0Z91BkR6/Vfk6lAupILsKZFFDYlgVmRdVa70Q7pcV338tQhTfZcyFULXl8CbMpkXozGyGq6vBfsVLFuJpc+0UHwNntcOSfkPxCq/r6khUX4agkz+UXdprkxal0tMMf5mnDB2D2bxH4L3z3u/Xg/8qnYNZtm06x0qmSMKF4Pjv+7YoL+0iFDlYWlihM8dCRZsivGJoq7CcS5RflNSMR2DO3CJWPm5zaZJg5Pq/4Qbz47Ql37F4+LyTgLrodTYl14s5xUbxl/znt5X0bLzI1Tlc1t970O/9Pj8dIWJ4L4qBJ/7lekKd8EH9H6QxqW5OYdwwiA7YOs6IOkIn4SGpsUR4UY5Q2pqpipwPaNOVEmvty8gO4N3Y3HXELkORwAROvr/h/lSEqtymX3K2icXE7n2t+OCLQbjOMy1F3JSo4JUh5gKne+CFoXqut8cW8Jm4Wg6eFEllQYPx9/h70e6rxUBaj2Vbf12WXdOn7SsV5G3l33c+R93/6JzcLuJX/yQ1A8A3qZ224kxlYpeTS+i2QiJ6Ll75q0nL0ej0sXGR2byA2A+Se/L7oy4ellHqOvsVuqLdpw/0dGAH9zOmo56f8vBKWRwtyG4KFVRCWcA2qiqu+fjV35EFZiTMdbD+l/MeWcySd53OdxiQl5TicjLAabgk11u/IUMPipCPnuBfeVA1jzXComInh6nV31C3vINFFu994SWt1BLhPEMvtPh3R7iynQpvMUCVb1G+wrFqWSgPjKQhdR1K8AucvGYODsFzj5sL1j/+A+sbjw49zjma7IgAMA/JpaxAqMwwJo8gJbgt2+1YMmN8D0xYcntHHUGxHcW0qV/7ZYTHtO8mWNyIimmTmZ1yqDgtHSvG/CM2WFGmQTzvQuQeX6cMcYhEhe0ryVFamYwGjCG7WabopSyzCUu+1uEqkQYjrJUtg3tu6wvLgWC2VnYKn9FYN4LMjS2wZ9adnZx5N08a5YVxpFWsjy/ZihnepzAEB2oZRImCQyAd9lvIeC7TGYU03sCTUMWKPAbFpqHC0Md3gEfS2M6JUPsEDafPwuaW5eGd7p/0u9XpMXSrU1OtVtMbi4L4LnJNQrojCbEL1enjkX14ZR8Eml+2NbbCp1hpCRiGaLclEZrh/FAbR0OzA5dtgCCNzBoi8jBJVPoI3WhH2QaAYtcoYbofxkdJ/yuAVneJlklgnjrWnrnrcEZrQKQrurfZch9ZJnMm7lFAAAAAAA=="},{"id":"royal","label":"Royal Frost","src":"data:image/webp;base64,UklGRoAFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSGkBAAARL6CmbQMWF1GvHREBPiLg2LbdpnoO9CL1JvVRPUkDkPXe/AcDyPfdH+qI/k+A/HfPatcF08Pelzx3+9yxBP2SWG72vScpFZEjWG1LcazqKXLVmmKsihSlKlFolUnYXi67OdFZ7X3P831PZ0s6e+0aVEGZpSVoxJl1mJtHwgwe1kJEPXrMnS4omxwdOpAUXAMKBk8CvuEiasQllDk2mMGjxdw8Oszo0WOKxwzwFDHP9bRg/eBymHa0dOK6mXOclulGr/T3ZLqbl00b6M50Rqd0I132StMGOlG6O11QnwiQO50UlwNkoAsua4ioR48pdNmjw9w8WkzwaDBScEnAGRdRA+6AEoUl1N3wLSaoQ4/JxqZsR/NsIdkjCbR4dBh1WAo0GPzaCnZA7eaCRi0Ff6yL+iEthWUmm+12uxDXoa4XwlDXMkhdQ1FqolDmmjXHsablCBVRSPO3jiXop4PQHj/Ehkc2amnXyL8aAFZQOCDwAwAAsBQAnQEqYABgAD8RbrBRrCWkIq1aq2mAIglBuNC4HuO2G+8cf2M6udlu/XnX9sIfkAzZGVNA8ZWckmHHe/yYxB7GUfQDxXqfQ6EkV2XgSeGOtB6w+/AWsWAMhddLauzcjWznVZYlmke5GScI3u4+3Yg4FiNiVdHcrMd/hhVI5qklN/dA7ofd93RYPaP97hqJfIj4Tugxcjpwwe6jiUo/9KcsWR+wLvyqW/b9ndmAAP75NP+U2Wlzq3GB168Brawz9SXi+YR3kcXKgXMPjbVM9yyuVFM/pQCz0oPWcC7L6m1oFThFJZ4U29A0IzygirPk9bk4gDoOxA/rqdHmLTP+oSFiW/W4kX/iwcID9iZnoy7iEELqiyNHkZEDNj6aCTi26lArAHy2f/+O7Sz5pI28WPCVSthcBkKIqwc8jfix2XrnohLFcvifRIDIYNp4Iv2+/Qwyl1v7OuvMbdp1O/v+gpUYJktAbXW+bk7NSAvKdRknRigksrOyukmLCn+zumdHDHrbe9Yfq5g2tWBVIRlAm3AHrg8hki0mXR4X4x6MD+y99cotTk4zinosCaYDmIf+11NWAPkizbJv8QOuQwHp/n5hyxjEgDZGPZu1FnaynD2AgllN7xNTERMkOj9AZMmEBYljWUhDa1R84z+2WncpwUxi5GpWRHW3Cx7Ba7NpHu+ENLSQ92M4rpWRqttlT5RS2dycP9Huer86tZk0I9mwicoOy53U+jU6Oy8NxY3YtXRRlGGewvymsbMU7tpWSr3uFHa0VR7sKVoF6RzdVaCXJ5nQnaY8IWgLTSvdnsyW3F/19fjf+fc1cNuNzTS2ahcYqr5kq5p1bbHp8oRdpOhyLDbbKJlpYSM8xstLGattfU1SbhCXkw1WkG9jVjcs0k9VIEBFi5gCCryrjkFnrhj/1rWsDVZ29vq+wOtxAEBCp1lhCBWVHf7BRpEhIn5+B/OsPW0DuRgmVcsRtR65h8lRrRZncB//lkrcBAf8NuYROyj8WnPM7R7VXkXVdG5DtY4/3dbd8/PUfbEExN01PYSqfmZ/lUG2APjWJtrU9UNQRWOuUBY+TrFGO2Ys/dnBZbor4jgdernWJeUrDWEk8KUx7udriFKgKwgS5lEArLp3BwEC/cxY8ZdH6ydEkb+XslzWDfpgqz7bKJKVUeopkQHfyoqFK64noTaSZV8jUCEMMi4MQtBdbKFZzu2Rby4S2h0Nffl6fdmj9a+sdAsE611b2xVb7B02i5l/6/juttmQQse/eXcJHaHzcL4C1toLtL5AuCVQHzlvUYrUeDM5wJtIqwzmsqaqF/X//1gz370Euwd1UlKhY8xn1tyLHhZlkyAA"},{"id":"shadow","label":"Shadow Ice","src":"data:image/webp;base64,UklGRhYFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSHEBAAARLyCmIVMamUtEBN0CjmzbbZuPoB6SxZ5KfUSvhJ7p738xlsD3n0Md0f8JkD9289Kyd0Qn/Z4dTavvDzTDBw0krX7OJH2Feo6xJlIkrc0UxyqluNV5hr4uMAx16+1lt10ajXXvrys21atj0+LZtHjYgNLiUT1MiwN1OD2AjgbqMMligZHRIINuBgWUDBQkd7o0wQpKcBnVKrygbjh1oN4ggEaDiElq2GBaiwNiJ0eLDEhZOosCuKnrLdTN6zUOXKOWycTPm9Q4zNPfJv49k9Vi3kjX093oEt1yZBuUrbeK8450MtH1RgGQjDxA7jYOIQPdzaII9GiRMa3FASMWDWg0iKDewIOOBg7U4oqAe5yCkho6zJ1ushBoq4YZ01lEzGjhMJPBWqBJ8VmwR1xxoBusOOHKTrj2gsdcV0Jzfb4uu6WYHmc4sW9nCGGqywwyVjUUfVWgaGuKcI4VDcnxU3EkMnwIwprGN1/Cmx6q15X8rwEAVlA4IH4DAADQFgCdASpgAGAAPxF0qVAsJqOisdgLgYAiCWQAzlnlSnKphn0W4zBmFOnFajQ0kicLmtEZWYWmD7jn16m2B6jtRI1vdwy2yIqz+OP83p2QbQ4+GbbDGlp4FjPXGYo56UNRcbEBMR2pPgujrPKlDMSn7XJHrE3Fm5swyWsTMPMMx1YKts/IE3GMyggQBLGq2v8LWHQr5/eud990tHDHa+ZXx2wa6aNEUUerkEq2PiW9g6rZTgScrYlHCS/XBURwAAD+93pD/jQkxrf118i+FFf0WoEV4Q0nV8P4a2M+AT0cJ9F3VpUCJ4n3n/kXdDInTiOl2Yra1zX9KpkzpqjflfiVuQ3oHk8T3eJYW0Zxz9Pq26btJX6aGUOg+IU4X349V7uV2S9lhoMW9fK+ywGDvAYmDSrnHcV0tDGr8jSAPuqDCQ/O7y8sW2/h105Us36/1Vdxl8e1Mo3IKW3avlrdk1Jrkf3Ex4VuFwWHGUzsJHSaioIjANAfEIsQjfdwePmxaa0y6aZWxTBmA3dkzLzwx//aB6z1LQd8+U3mclwlK4Z3G+mg58X6p0e28WUm7w5O6e72CDSPXC9sFn/tjLVmn4q3iUN5pqB0VDQ6oekCaghWkbSFxpKIq+5k+IL7k6HjGHmRa0ZN8Y+UQjVwZn3B4h3E/wctfH5ap+bE7Pq7m9+1BGJj3NF14S9nw1EE3o8lyMbp8wxc8kqDArG5hUAAK9xkLkFdfEgUxmHfoU9+V5BtFMots1kw49nU1sa8sp6wDbME2twwte9yHAPdwIYiEyu7zHaPHfZ9DDBCiZAI48x1BFYIaoNeu3MFbZjUNdQ6GAUqpfZ6n1N/E+v0BpBOnraf2c1EobpqBejvEHfmbDUEsKvgjID0gkhTNhfYbZR/7P3Tu88ZcHYKANhO/tuwv9SOWB4zn46W11IG3ETTNXcCwDhxQTYHesMzCBFdluSBdod4EYmuQme5Ar0yWqavGwTMi4KHTbGyydECgsgPK4UTdTxHgxq8u0JMQrJH837by2uTsceJEJptw8ShKhgfh4tGsXOAcPu1qpfp9nCFDpQkSClJfR770rzKgbLsC9KzKgl5c+xIqWwJZXgGeqTBFCEunBubj8K7rtK2NRtD4bd5L5sdzlhgD+y3l/BgEgJPDEoUnjUb3no4O2jZsU8fpT7NkdUwosz0xWE+LAAAAAA="},{"id":"wolf","label":"Frost Wolf","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M53%2082%20L39%2017%20Q65%2021%2091%2056%20L165%2056%20Q191%2021%20217%2017%20L203%2082Z%22%20fill%3D%22%23758caa%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M53%2033%20L61%2070%20L80%2060Z%22%20fill%3D%22%23c6e5f1%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M203%2033%20L195%2070%20L176%2060Z%22%20fill%3D%22%23c6e5f1%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23809bb4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23536a86%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M54%2085%20Q76%20105%2093%20115%20L128%20150%20L163%20115%20Q181%20105%20202%2085%20L193%20145%20Q128%20172%2063%20145Z%22%20fill%3D%22%23e4f0f3%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M74%2090%20L105%2098%20L100%20112%20L77%20105Z%22%20fill%3D%22%2372efff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M182%2090%20L151%2098%20L156%20112%20L179%20105Z%22%20fill%3D%22%2372efff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22126%22%20rx%3D%2237%22%20ry%3D%2223%22%20fill%3D%22%23d9e7ee%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22116%22%20rx%3D%2212%22%20ry%3D%228%22%20fill%3D%22%2330363b%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M128%20124%20L128%20132%20M128%20132%20Q116%20139%20110%20132%20M128%20132%20Q140%20139%20146%20132%22%20fill%3D%22none%22%20stroke%3D%22%2330363b%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23b9d1e4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"fox","label":"Arctic Fox","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M53%2082%20L39%2017%20Q65%2021%2091%2056%20L165%2056%20Q191%2021%20217%2017%20L203%2082Z%22%20fill%3D%22%23d86f3e%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M53%2033%20L61%2070%20L80%2060Z%22%20fill%3D%22%23ffdec2%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M203%2033%20L195%2070%20L176%2060Z%22%20fill%3D%22%23ffdec2%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23ec9855%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23b65836%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M52%2087%20Q82%20100%20128%20138%20Q174%20100%20204%2087%20L199%20148%20Q128%20176%2057%20148Z%22%20fill%3D%22%23fff1d8%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22126%22%20rx%3D%2237%22%20ry%3D%2223%22%20fill%3D%22%23fff1d8%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22116%22%20rx%3D%2212%22%20ry%3D%228%22%20fill%3D%22%2330363b%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M128%20124%20L128%20132%20M128%20132%20Q116%20139%20110%20132%20M128%20132%20Q140%20139%20146%20132%22%20fill%3D%22none%22%20stroke%3D%22%2330363b%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23f4ca89%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"penguin","label":"Ice Penguin","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23283747%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%2317232f%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20137%20Q54%2064%2095%2065%20Q128%2065%20128%2086%20Q128%2065%20161%2065%20Q202%2064%20200%20137%20Q128%20172%2056%20137Z%22%20fill%3D%22%23f7f8e9%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%22100%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%23192330%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%22100%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%23192330%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2296%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2296%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M128%20111%20L108%20124%20L128%20139%20L148%20124Z%22%20fill%3D%22%23f2ac45%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23537caa%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"owl","label":"Snow Owl","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M53%2082%20L39%2017%20Q65%2021%2091%2056%20L165%2056%20Q191%2021%20217%2017%20L203%2082Z%22%20fill%3D%22%23bfcbd1%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M53%2033%20L61%2070%20L80%2060Z%22%20fill%3D%22%239eabc0%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M203%2033%20L195%2070%20L176%2060Z%22%20fill%3D%22%239eabc0%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23ecede1%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23bdc9cb%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2291%22%20cy%3D%2298%22%20rx%3D%2233%22%20ry%3D%2233%22%20fill%3D%22%23d1dce0%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22165%22%20cy%3D%2298%22%20rx%3D%2233%22%20ry%3D%2233%22%20fill%3D%22%23d1dce0%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%2291%22%20cy%3D%2298%22%20rx%3D%2223%22%20ry%3D%2223%22%20fill%3D%22%23e4ad43%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22165%22%20cy%3D%2298%22%20rx%3D%2223%22%20ry%3D%2223%22%20fill%3D%22%23e4ad43%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%2291%22%20cy%3D%2298%22%20rx%3D%2211%22%20ry%3D%2211%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22165%22%20cy%3D%2298%22%20rx%3D%2211%22%20ry%3D%2211%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2287%22%20cy%3D%2292%22%20rx%3D%224%22%20ry%3D%224%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22161%22%20cy%3D%2292%22%20rx%3D%224%22%20ry%3D%224%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M116%20117%20L128%20139%20L140%20117Z%22%20fill%3D%22%23d9a13f%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%239eabbc%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"dragon","label":"Ice Dragon","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M49%20103%20Q25%20102%2014%2067%20Q48%2072%2073%2091%20L67%20131Z%22%20fill%3D%22%2383d5e5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M207%20103%20Q231%20102%20242%2067%20Q208%2072%20183%2091%20L189%20131Z%22%20fill%3D%22%2383d5e5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M72%2068%20L48%2020%20L101%2052%20L128%2012%20L155%2052%20L208%2020%20L184%2068Z%22%20fill%3D%22%23b6efff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%234086a8%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23275570%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2043%20L111%2069%20L128%2090%20L145%2069Z%22%20fill%3D%22%239ce5f1%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M73%2087%20L109%2099%20L94%20114%20L70%20104Z%22%20fill%3D%22%23e5f9ac%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M183%2087%20L147%2099%20L162%20114%20L186%20104Z%22%20fill%3D%22%23e5f9ac%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M91%20125%20Q128%20109%20165%20125%20L156%20144%20Q128%20156%20100%20144Z%22%20fill%3D%22%2376bbc4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22113%22%20cy%3D%22131%22%20rx%3D%224%22%20ry%3D%224%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22143%22%20cy%3D%22131%22%20rx%3D%224%22%20ry%3D%224%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%2370bfd2%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"yeti","label":"Yeti","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M37%20139%20L29%20110%20L42%2091%20L31%2069%20L59%2063%20L53%2038%20L83%2046%20L102%2019%20L128%2036%20L154%2019%20L173%2046%20L203%2038%20L197%2063%20L225%2069%20L214%2091%20L227%20110%20L219%20139%20L204%20181%20Q128%20213%2052%20181Z%22%20fill%3D%22%23dceff5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22110%22%20rx%3D%2266%22%20ry%3D%2250%22%20fill%3D%22%2375a9c5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%225%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2298%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2327394c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2298%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2327394c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2294%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2294%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M94%20133%20Q128%20145%20162%20133%20L153%20150%20L103%20150Z%22%20fill%3D%22%23293b4b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M105%20134%20L112%20145%20L119%20136%20M137%20136%20L144%20145%20L151%20134%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23eef9fd%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"rabbit","label":"Snow Rabbit","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cellipse%20cx%3D%2279%22%20cy%3D%2248%22%20rx%3D%2220%22%20ry%3D%2245%22%20fill%3D%22%23e9edf4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22177%22%20cy%3D%2248%22%20rx%3D%2220%22%20ry%3D%2245%22%20fill%3D%22%23e9edf4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%2279%22%20cy%3D%2245%22%20rx%3D%229%22%20ry%3D%2230%22%20fill%3D%22%23e9aabc%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22177%22%20cy%3D%2245%22%20rx%3D%229%22%20ry%3D%2230%22%20fill%3D%22%23e9aabc%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23f5f0e9%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23cbd5e0%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22126%22%20rx%3D%2237%22%20ry%3D%2223%22%20fill%3D%22%23fff7ef%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22116%22%20rx%3D%2212%22%20ry%3D%228%22%20fill%3D%22%23bb718a%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M128%20124%20L128%20132%20M128%20132%20Q116%20139%20110%20132%20M128%20132%20Q140%20139%20146%20132%22%20fill%3D%22none%22%20stroke%3D%22%23bb718a%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M116%20139%20L128%20139%20L128%20153%20L116%20153Z%20M128%20139%20L140%20139%20L140%20153%20L128%20153Z%22%20fill%3D%22%23fff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%222%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23c3a9d8%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"reindeer","label":"Reindeer","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M72%2068%20L56%2042%20L42%2036%20M56%2042%20L59%2020%20M48%2032%20L32%2019%20M184%2068%20L200%2042%20L214%2036%20M200%2042%20L197%2020%20M208%2032%20L224%2019%22%20fill%3D%22none%22%20stroke%3D%22%235e4439%22%20stroke-width%3D%2213%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2257%22%20cy%3D%2269%22%20rx%3D%2226%22%20ry%3D%2214%22%20fill%3D%22%23ac714a%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22199%22%20cy%3D%2269%22%20rx%3D%2226%22%20ry%3D%2214%22%20fill%3D%22%23ac714a%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23b9895b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23865c43%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22126%22%20rx%3D%2237%22%20ry%3D%2225%22%20fill%3D%22%23ecd5b7%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22117%22%20rx%3D%2215%22%20ry%3D%2211%22%20fill%3D%22%23d43d40%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23e6bc81%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"panda","label":"Snow Panda","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cellipse%20cx%3D%2267%22%20cy%3D%2249%22%20rx%3D%2226%22%20ry%3D%2226%22%20fill%3D%22%2329313b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22189%22%20cy%3D%2249%22%20rx%3D%2226%22%20ry%3D%2226%22%20fill%3D%22%2329313b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%2267%22%20cy%3D%2249%22%20rx%3D%2215%22%20ry%3D%2215%22%20fill%3D%22%2352606d%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22189%22%20cy%3D%2249%22%20rx%3D%2215%22%20ry%3D%2215%22%20fill%3D%22%2352606d%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23f1f0e5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23c9cfd2%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2299%22%20rx%3D%2226%22%20ry%3D%2232%22%20fill%3D%22%23303a43%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22166%22%20cy%3D%2299%22%20rx%3D%2226%22%20ry%3D%2232%22%20fill%3D%22%23303a43%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%230e141b%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%230e141b%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22126%22%20rx%3D%2237%22%20ry%3D%2223%22%20fill%3D%22%23fffbed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22116%22%20rx%3D%2212%22%20ry%3D%228%22%20fill%3D%22%2330363b%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M128%20124%20L128%20132%20M128%20132%20Q116%20139%20110%20132%20M128%20132%20Q140%20139%20146%20132%22%20fill%3D%22none%22%20stroke%3D%22%2330363b%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23535e6d%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"snowman","label":"Snowman","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M65%2064%20L77%2013%20L179%2013%20L191%2064Z%22%20fill%3D%22%2335445a%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M70%2046%20L186%2046%20L191%2064%20L65%2064Z%22%20fill%3D%22%23ba4454%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M44%2062%20Q128%2046%20212%2062%20L210%2076%20Q128%2092%2046%2076Z%22%20fill%3D%22%23253443%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23f8f5e9%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23c8dde3%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2293%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22163%22%20cy%3D%2299%22%20rx%3D%229%22%20ry%3D%2213%22%20fill%3D%22%2317232c%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22160%22%20cy%3D%2295%22%20rx%3D%223.2%22%20ry%3D%223.2%22%20fill%3D%22%23fff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M124%20111%20L164%20127%20L124%20137Z%22%20fill%3D%22%23e58e39%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2299%22%20cy%3D%22142%22%20rx%3D%223%22%20ry%3D%223%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22113%22%20cy%3D%22148%22%20rx%3D%223%22%20ry%3D%223%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22150%22%20rx%3D%223%22%20ry%3D%223%22%20fill%3D%22%23242b33%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23b84754%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"viking","label":"Frost Viking","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M60%20100%20Q18%2075%2018%2024%20Q50%2043%2084%2070%20L91%20100Z%22%20fill%3D%22%23f2e6c6%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M196%20100%20Q238%2075%20238%2024%20Q206%2043%20172%2070%20L165%20100Z%22%20fill%3D%22%23f2e6c6%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23758697%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23465666%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M117%2036%20L139%2036%20L148%20151%20L108%20151Z%22%20fill%3D%22%23b2c4cd%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M53%20100%20Q128%2076%20203%20100%20L200%20122%20Q128%20112%2056%20122Z%22%20fill%3D%22%23b0bdc4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2273%22%20cy%3D%22107%22%20rx%3D%225%22%20ry%3D%225%22%20fill%3D%22%235e7285%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22183%22%20cy%3D%22107%22%20rx%3D%225%22%20ry%3D%225%22%20fill%3D%22%235e7285%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23b5c5ce%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"samurai","label":"Snow Samurai","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M47%2064%20L30%20122%20L20%20170%20L67%20185%20L83%2080Z%22%20fill%3D%22%23a42e43%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M209%2064%20L226%20122%20L236%20170%20L189%20185%20L173%2080Z%22%20fill%3D%22%23a42e43%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%2381314b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23452d44%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2016%20Q101%2048%2077%2035%20Q91%2072%20128%2078%20Q165%2072%20179%2035%20Q155%2048%20128%2016Z%22%20fill%3D%22%23e7c365%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M47%20113%20Q128%2090%20209%20113%20L203%20144%20Q128%20165%2053%20144Z%22%20fill%3D%22%23283747%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M75%20124%20L111%20128%20M145%20128%20L181%20124%22%20fill%3D%22none%22%20stroke%3D%22%238ce4f8%22%20stroke-width%3D%227%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23ba485b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"knight","label":"Glacier Knight","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%238babc0%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%234f697f%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M113%2035%20L143%2035%20L152%2077%20L104%2077Z%22%20fill%3D%22%23c0d8e1%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%2088%20Q128%2064%20213%2088%20L207%20151%20Q128%20170%2049%20151Z%22%20fill%3D%22%23d0e0e5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20103%20Q128%2085%20199%20103%20L197%20120%20Q128%20108%2059%20120Z%22%20fill%3D%22%23263846%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M87%20128%20L87%20144%20M107%20132%20L107%20148%20M128%20134%20L128%20150%20M149%20132%20L149%20148%20M169%20128%20L169%20144%22%20fill%3D%22none%22%20stroke%3D%22%2348647b%22%20stroke-width%3D%225%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%238aafc4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"astronaut","label":"Space Explorer","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22112%22%20rx%3D%2291%22%20ry%3D%2286%22%20fill%3D%22%23eef1eb%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22112%22%20rx%3D%2276%22%20ry%3D%2267%22%20fill%3D%22%23bac8d4%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%224%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22107%22%20rx%3D%2265%22%20ry%3D%2256%22%20fill%3D%22%23253d58%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M70%2098%20Q87%2059%20132%2059%20L113%2072%20Q84%2078%2076%20109Z%22%20fill%3D%22%239bdaf0%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2253%22%20cy%3D%22110%22%20rx%3D%2213%22%20ry%3D%2213%22%20fill%3D%22%23adbac6%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cellipse%20cx%3D%22203%22%20cy%3D%22110%22%20rx%3D%2213%22%20ry%3D%2213%22%20fill%3D%22%23adbac6%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M99%20143%20L157%20143%20L149%20158%20L107%20158Z%22%20fill%3D%22%23e2a04b%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23f3f5ef%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"cyber","label":"Cyber Frost","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M45%2073%20L66%2042%20L100%2042%20L115%2028%20L141%2028%20L156%2042%20L190%2042%20L211%2073%20L221%20142%20L194%20174%20L62%20174%20L35%20142Z%22%20fill%3D%22%23344965%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M46%2083%20L78%2072%20L101%2084%20L155%2084%20L178%2072%20L210%2083%20L202%20119%20L169%20133%20L87%20133%20L54%20119Z%22%20fill%3D%22%23142735%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M65%20103%20L96%20109%20L112%2097%20M191%20103%20L160%20109%20L144%2097%22%20fill%3D%22none%22%20stroke%3D%22%234cf3ed%22%20stroke-width%3D%227%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2047%20L141%2060%20L128%2073%20L115%2060Z%22%20fill%3D%22%2362eae9%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M70%20145%20H104%20M152%20145%20H186%22%20fill%3D%22none%22%20stroke%3D%22%2364e5f3%22%20stroke-width%3D%225%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23546c8d%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23172c3c%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%234cf3ed%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"witch","label":"Winter Witch","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M56%20126%20Q73%2083%20105%2029%20L156%207%20L146%2054%20L201%20126Z%22%20fill%3D%22%2363517f%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M81%2091%20Q128%20110%20178%2091%20L194%20118%20Q128%20140%2065%20118Z%22%20fill%3D%22%23303245%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2096%20L144%20112%20L128%20128%20L112%20112Z%22%20fill%3D%22%23a4eaff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M22%20133%20Q128%20104%20234%20133%20L224%20151%20Q128%20177%2032%20151Z%22%20fill%3D%22%23796695%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23554267%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23302a42%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%23b4a1db%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"mushroom","label":"Frost Mushroom","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M22%20124%20Q29%2031%20128%2025%20Q227%2031%20234%20124%20Q217%20151%20128%20151%20Q39%20151%2022%20124Z%22%20fill%3D%22%235baebf%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M34%20115%20Q128%20142%20222%20115%20Q219%20144%20128%20147%20Q37%20144%2034%20115Z%22%20fill%3D%22%232b829a%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cellipse%20cx%3D%2283%22%20cy%3D%2265%22%20rx%3D%2221%22%20ry%3D%2215%22%20fill%3D%22%23d7f4ed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22165%22%20cy%3D%2254%22%20rx%3D%2224%22%20ry%3D%2216%22%20fill%3D%22%23d7f4ed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22103%22%20rx%3D%2223%22%20ry%3D%2217%22%20fill%3D%22%23d7f4ed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%2249%22%20cy%3D%22109%22%20rx%3D%2212%22%20ry%3D%228%22%20fill%3D%22%23d7f4ed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cellipse%20cx%3D%22202%22%20cy%3D%2298%22%20rx%3D%2214%22%20ry%3D%229%22%20fill%3D%22%23d7f4ed%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23d6e8df%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"crystal","label":"Glacier Crystal","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M48%20128%20L27%2071%20L52%2035%20L80%2087%20L98%2035%20L128%208%20L158%2035%20L176%2087%20L204%2035%20L229%2071%20L208%20128Z%22%20fill%3D%22%2370b6d3%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M98%2035%20L128%208%20L128%20112%20L80%2087Z%22%20fill%3D%22%23bceef7%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%208%20L158%2035%20L176%2087%20L128%20112Z%22%20fill%3D%22%23428cb4%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M52%2035%20L55%20105%20L27%2071Z%20M204%2035%20L201%20105%20L229%2071Z%22%20fill%3D%22%23a9e3f2%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%236194b5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%233b617e%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2060%20L162%2094%20L128%20128%20L94%2094Z%22%20fill%3D%22%23c1f3fa%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2060%20L128%2094%20L94%2094Z%22%20fill%3D%22%23f0ffff%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2094%20L162%2094%20L128%20128Z%22%20fill%3D%22%2357b9d6%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23a2d8e8%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"phantom","label":"Winter Phantom","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M42%20157%20Q33%20101%2060%2063%20Q79%2041%2093%2021%20Q109%2042%20128%2017%20Q147%2042%20163%2021%20Q177%2041%20196%2063%20Q223%20101%20214%20157%20L196%20184%20L173%20173%20L149%20191%20L128%20178%20L107%20191%20L83%20173%20L60%20184Z%22%20fill%3D%22%23313b59%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20114%20Q128%2059%20199%20114%20L190%20148%20Q128%20171%2066%20148Z%22%20fill%3D%22%23182639%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M77%20106%20L110%20119%20L101%20130%20L75%20121Z%22%20fill%3D%22%23a7f4f1%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M179%20106%20L146%20119%20L155%20130%20L181%20121Z%22%20fill%3D%22%23a7f4f1%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%2352638a%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23131f35%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%2395b5d8%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"},{"id":"crown","label":"Frozen Crown","src":"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cg%20transform%3D%22rotate(-90%20128%20128)%22%3E%3Cpath%20d%3D%22M43%20149%20Q34%20100%2059%2064%20Q82%2036%20128%2035%20Q175%2035%20197%2065%20Q223%20103%20213%20149%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%23afc8dc%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M56%20128%20Q66%20170%20128%20175%20Q188%20172%20203%20128%20L207%20181%20Q128%20209%2049%20181Z%22%20fill%3D%22%237595b5%22%20stroke%3D%22none%22%20stroke-width%3D%220%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M44%20126%20L29%2046%20L77%2080%20L94%2030%20L128%2065%20L162%2030%20L179%2080%20L227%2046%20L212%20126Z%22%20fill%3D%22%23a8e4f0%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M44%20126%20L49%20148%20Q128%20167%20207%20148%20L212%20126Z%22%20fill%3D%22%235d9bb8%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%2086%20L147%20105%20L128%20124%20L109%20105Z%22%20fill%3D%22%23edfaff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M76%20101%20L86%20111%20L76%20121%20L66%20111Z%22%20fill%3D%22%23d6f7ff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M180%20101%20L190%20111%20L180%20121%20L170%20111Z%22%20fill%3D%22%23d6f7ff%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cg%20transform%3D%22translate(128%2052)%20rotate(0)%22%3E%3Cpath%20d%3D%22M0%20-10%20V10%20M-2.8000000000000003%20-6.800000000000001%20L0%20-4.3%20L2.8000000000000003%20-6.800000000000001%20M-2.8000000000000003%206.800000000000001%20L0%204.3%20L2.8000000000000003%206.800000000000001%22%20fill%3D%22none%22%20stroke%3D%22%23f1fbff%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate(128%2052)%20rotate(60)%22%3E%3Cpath%20d%3D%22M0%20-10%20V10%20M-2.8000000000000003%20-6.800000000000001%20L0%20-4.3%20L2.8000000000000003%20-6.800000000000001%20M-2.8000000000000003%206.800000000000001%20L0%204.3%20L2.8000000000000003%206.800000000000001%22%20fill%3D%22none%22%20stroke%3D%22%23f1fbff%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate(128%2052)%20rotate(120)%22%3E%3Cpath%20d%3D%22M0%20-10%20V10%20M-2.8000000000000003%20-6.800000000000001%20L0%20-4.3%20L2.8000000000000003%20-6.800000000000001%20M-2.8000000000000003%206.800000000000001%20L0%204.3%20L2.8000000000000003%206.800000000000001%22%20fill%3D%22none%22%20stroke%3D%22%23f1fbff%22%20stroke-width%3D%223%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M43%20151%20Q128%20168%20213%20151%20L210%20182%20Q128%20215%2046%20182Z%22%20fill%3D%22%23d2ebf5%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M57%20170%20Q128%20185%20199%20170%20L197%20185%20Q128%20209%2059%20185Z%22%20fill%3D%22%23293744%22%20stroke%3D%22%23242b33%22%20stroke-width%3D%226%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M62%20167%20Q128%20181%20194%20167%22%20fill%3D%22none%22%20stroke%3D%22%238295a1%22%20stroke-width%3D%224%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E"}]);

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

    // Bush Hat collection: individually composed sprites, no shared badge template.
    const NX_BUSH_INK='#26332d';
    function nxBushArtwork(){
        const ink=NX_BUSH_INK;
        const path=(d,f,stroke=ink,w=5)=>'<path d="'+d+'" fill="'+f+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round"/>';
        const line=(d,c=ink,w=3)=>path(d,'none',c,w);
        const ellipse=(x,y,rx,ry,f,stroke=ink,w=5)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+stroke+'" stroke-width="'+w+'"/>';
        const circle=(x,y,r,f,stroke=ink,w=5)=>ellipse(x,y,r,r,f,stroke,w);
        const group=(body,t)=>'<g transform="'+t+'">'+body+'</g>';
        const leaf=(f='#6da84e',vein='#40673d')=>path('M0 0 Q-38 -18 -29 -46 Q-12 -72 0 -89 Q27 -70 34 -43 Q40 -16 0 0Z',f)+line('M0 -3 Q-3 -32 0 -72 M0 -34 L-15 -47 M0 -46 L17 -57',vein,3);
        const leaves=(angles,x,y,colors,scale=1)=>angles.map((a,i)=>group(leaf(colors[i%colors.length]),'translate('+x+' '+y+') rotate('+a+') scale('+scale+')')).join('');
        const band=(fill='#c7b183',stroke=ink)=>path('M34 144 Q100 160 166 144 L164 167 Q100 183 36 167Z',fill,stroke,5)+line('M46 158 Q100 171 154 158',stroke,2);
        const eye=(x,y,r=8)=>circle(x,y,r,'#27332e','none',0)+circle(x-2,y-3,2.4,'#fff','none',0);
        const shine=(d)=>line(d,'#fff5d8',4);
        const make=(key,label,body,real=false)=>{
            const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 200 200"><g transform="rotate(-90 100 100)" stroke-linejoin="round" stroke-linecap="round">'+body+'</g></svg>';
            return {id:'bush-'+key,label,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),realistic:real};
        };
        const a=[];
        // 1. Leafy crown: asymmetrical foliage and red berries.
        a.push(make('wild-berry','Wild Berry Crown',
            leaves([-78,-47,-15,22,57,90],100,114,['#4d8845','#78ad54','#90c868','#4c8d58'],.95)+
            path('M33 140 Q32 112 57 112 Q76 89 105 106 Q130 92 162 122 L171 151 Q100 180 33 151Z','#558e48')+
            circle(58,126,11,'#cb4c59')+circle(73,116,8,'#e77165')+circle(141,126,10,'#c74353')+circle(139,122,3,'#ffd5be','none',0)+
            band('#8b6842')));
        // 2. A red fly agaric, with a round cap and cream gills.
        a.push(make('toadstool','Scarlet Toadstool',
            path('M68 120 Q63 151 59 168 Q100 187 141 168 Q137 146 132 120Z','#e7cdb2')+
            ellipse(100,125,81,27,'#f3d9b8')+
            [45,68,100,132,155].map(x=>line('M'+x+' 126 Q100 145 100 151','#ac8066',2)).join('')+
            path('M20 121 Q16 86 48 52 Q72 27 100 28 Q136 28 160 59 Q187 86 180 121 Q100 150 20 121Z','#c84d51')+
            ellipse(59,76,15,10,'#f9e6d3','none',0)+ellipse(109,49,12,8,'#f9e6d3','none',0)+ellipse(141,88,17,11,'#f9e6d3','none',0)+ellipse(91,112,10,7,'#f9e6d3','none',0)+shine('M37 99 Q37 75 54 62')));
        // 3. Cactus in a tiny terracotta planter.
        a.push(make('cactus','Desert Cactus',
            path('M76 137 L76 63 Q76 35 100 35 Q124 35 124 63 L124 99 Q144 98 144 77 L144 64 Q159 50 169 66 L169 89 Q168 122 124 125 L124 142 L76 142 L76 119 Q31 119 31 88 L31 77 Q32 62 47 64 Q57 66 57 79 L57 90 Q59 101 76 101Z','#55a16b')+
            line('M93 49 L93 130 M107 50 L107 129','#33765a',3)+
            [[88,69],[113,84],[100,112],[42,85],[158,79]].map(([x,y])=>line('M'+(x-4)+' '+(y-3)+' l8 6 m-4 -9 v10','#d7d9a0',2)).join('')+
            path('M44 137 L56 174 Q100 185 144 174 L156 137Z','#b97250')+path('M38 129 Q100 143 162 129 L160 148 Q100 159 40 148Z','#d58d63')+
            path('M100 37 Q80 19 96 15 Q108 15 110 30 Q126 20 131 31 Q124 46 100 37Z','#f1a4bd')));
        // 4. Sunflower: individual petals around a seed head.
        a.push(make('sunflower','Golden Sunflower',
            Array.from({length:12},(_,i)=>group(path('M100 82 Q75 50 86 24 Q100 5 114 24 Q125 50 100 82Z','#e9b64d','#875f34',4),'rotate('+i*30+' 100 97)')).join('')+
            circle(100,97,46,'#825336','#553b31',5)+
            Array.from({length:23},(_,i)=>{const t=i*2.39996,r=6+Math.sqrt(i)*6;return ellipse(100+Math.cos(t)*r,97+Math.sin(t)*r,3,5,'#c99a58','none',0);}).join('')+
            path('M61 152 Q27 125 23 153 Q46 180 83 165 M137 151 Q173 124 177 154 Q153 178 117 165','#5e9659')+band('#5f914d')));
        // 5. Frog cap.
        a.push(make('frog','Pond Frog',
            path('M25 127 Q20 85 48 63 Q42 29 70 28 Q91 28 100 56 Q109 28 130 28 Q158 29 152 63 Q180 85 175 127 L165 159 Q100 184 35 159Z','#77b96c')+
            ellipse(70,54,18,19,'#eaf0b2')+ellipse(130,54,18,19,'#eaf0b2')+eye(70,54,9)+eye(130,54,9)+
            ellipse(100,124,62,38,'#bcd88e','none',0)+line('M57 115 Q100 150 143 115',ink,4)+ellipse(47,103,10,6,'#dd9a91','none',0)+ellipse(153,103,10,6,'#dd9a91','none',0)+band('#588c54')));
        // 6. Owl, with separate feather lobes and large golden eyes.
        a.push(make('owl','Woodland Owl',
            path('M30 62 L29 23 L67 46 Q100 32 133 46 L171 23 L170 62 Q189 96 168 146 Q100 184 32 146 Q11 96 30 62Z','#9a7958')+
            path('M29 91 Q42 49 76 55 Q91 58 100 79 Q109 58 124 55 Q158 49 171 91 Q159 130 129 135 L100 146 L71 135 Q41 130 29 91Z','#e4cba3')+
            circle(69,92,25,'#d7a952')+circle(131,92,25,'#d7a952')+eye(69,92,13)+eye(131,92,13)+path('M88 109 L112 109 L100 133Z','#c7843c')+
            line('M42 144 l10 8 m9 -2 l10 8 m58 0 l10 -8 m9 2 l10 -8','#604a3b',3)+band('#81664e')));
        // 7. Hedgehog: spined outer silhouette and a small face.
        a.push(make('hedgehog','Bramble Hedgehog',
            path('M23 139 L12 113 L30 105 L13 82 L39 75 L25 51 L54 49 L48 24 L76 38 L100 15 L120 38 L148 24 L144 49 L175 51 L161 75 L187 82 L170 105 L188 113 L177 139 Q100 191 23 139Z','#86664e')+
            path('M47 132 Q49 83 100 69 Q151 83 153 132 Q139 165 100 177 Q61 165 47 132Z','#e8cba0')+
            ellipse(61,94,12,15,'#cfa482')+ellipse(139,94,12,15,'#cfa482')+eye(75,125)+eye(125,125)+ellipse(100,143,12,8,'#413832')+line('M100 150 v7 m-10 -2 q10 8 20 0',ink,2)+band('#8b684d')));
        // 8. Beetle carapace.
        a.push(make('beetle','Emerald Scarab',
            path('M64 60 Q33 27 51 18 M136 60 Q167 27 149 18','none','#34433a',8)+
            path('M44 68 L18 51 M38 101 L12 104 M46 135 L21 155 M156 68 L182 51 M162 101 L188 104 M154 135 L179 155','none',ink,8)+
            ellipse(100,61,43,33,'#365b4b')+ellipse(100,112,68,62,'#389b88')+
            path('M100 53 Q52 62 39 101 Q37 151 96 171Z','#71b89b')+path('M100 53 Q148 62 161 101 Q163 151 104 171Z','#2e776e')+
            line('M100 54 V171','#234c45',5)+shine('M55 91 Q68 67 86 66')+line('M126 75 Q150 104 144 137','#a2d4b8',3)+band('#b2a46c')));
        // 9. Lotus with layered petals, rather than a recolored crown.
        a.push(make('lotus','Pink Lotus',
            ellipse(100,142,82,35,'#477e62')+
            path('M100 144 Q23 151 15 91 Q50 85 89 119 Q58 55 100 15 Q142 55 111 119 Q150 85 185 91 Q177 151 100 144Z','#f1a1b5')+
            path('M100 151 Q25 141 29 60 Q76 69 100 123 Q124 69 171 60 Q175 141 100 151Z','#dc7799')+
            path('M100 156 Q47 131 59 80 Q100 91 100 131 Q100 91 141 80 Q153 131 100 156Z','#f9c2ca')+
            ellipse(100,130,22,15,'#edc473','#a57b43',3)+band('#6a9970')));
        // 10. Acorn with tile-textured cup.
        a.push(make('acorn','Oak Acorn',
            path('M38 87 Q38 145 100 181 Q162 145 162 87Z','#bc8350')+path('M100 40 Q93 23 112 13','none','#72513c',9)+
            path('M28 89 Q23 46 61 34 Q100 18 139 34 Q177 46 172 89 Q100 113 28 89Z','#8a6546')+
            [48,65,82].map((y,i)=>Array.from({length:6},(_,j)=>path('M'+(33+j*22+i%2*8)+' '+y+' l10 -9 10 9 -10 9Z','#aa8054','#73543f',1.8)).join('')).join('')+
            shine('M52 119 Q65 144 83 154')+band('#856347')));
        // 11. Honeycomb with tiny bee.
        a.push(make('honey','Honey Keeper',
            path('M39 54 L100 20 L161 54 L176 119 L150 159 L50 159 L24 119Z','#c28e43')+
            [[100,55],[64,75],[136,75],[100,96],[64,117],[136,117],[100,137]].map(([x,y],i)=>group(path('M0 -21 L18 -10 L18 10 L0 21 L-18 10 L-18 -10Z',i%2?'#f1bc53':'#e7a339','#875b32',3),'translate('+x+' '+y+')')).join('')+
            group(ellipse(-13,-12,14,9,'#e6eff1','#75868b',2)+ellipse(13,-12,14,9,'#e6eff1','#75868b',2)+ellipse(0,0,20,12,'#ebc75e')+line('M-7 -10 V10 M6 -10 V10','#5e4830',6)+circle(19,0,7,'#5e4830','none',0),'translate(147 42) rotate(-24)')+
            band('#b38143')));
        // 12. Bonsai, with a twisting trunk and three separate foliage pads.
        a.push(make('bonsai','Tiny Bonsai',
            path('M89 142 Q66 110 96 91 Q114 74 105 45 L119 45 Q137 82 110 105 Q97 121 116 142Z','#a47950')+
            line('M97 104 Q73 84 54 80 M116 83 Q141 64 157 66','#76543c',7)+
            path('M16 82 Q18 57 45 53 Q59 38 81 53 Q104 48 109 74 Q97 93 16 82Z','#629c5b')+
            path('M64 47 Q71 24 96 25 Q113 7 132 27 Q156 24 165 49 Q134 67 64 47Z','#85b96a')+
            path('M115 82 Q120 60 141 55 Q161 40 177 59 Q191 66 187 85 Q154 100 115 82Z','#4e8758')+
            path('M35 135 L46 169 Q100 185 154 169 L165 135Z','#a66251')+path('M28 128 Q100 143 172 128 L170 146 Q100 160 30 146Z','#d78e72')));
        // 13. Bamboo basket with recognizable stalks.
        a.push(make('bamboo','Bamboo Ranger',
            [[52,-19],[78,-9],[105,5],[133,15]].map(([x,a],i)=>group(path('M-9 0 L-9 -101 Q0 -106 9 -101 L9 0Z',i%2?'#a6c76c':'#719b4e','#41684a',3)+[-30,-63,-90].map(y=>line('M-8 '+y+' H8','#476b43',2.5)).join('')+group(leaf('#85b963'),'translate(0 -72) rotate('+(i%2?-58:58)+') scale(.48)'),'translate('+x+' 137) rotate('+a+')')).join('')+
            path('M27 118 Q100 140 173 118 L162 168 Q100 187 38 168Z','#d6b574')+
            [128,138,148,158,168].map(y=>line('M36 '+y+' Q100 '+(y+17)+' 164 '+y,'#927348',2)).join('')+
            [50,70,90,110,130,150].map(x=>line('M'+x+' 126 L'+(x+6)+' 171','#9c7d4d',2)).join('')+band('#bb955b')));
        // 14. Raven head and beak.
        a.push(make('raven','Midnight Raven',
            path('M32 100 Q30 53 73 37 L83 16 L96 37 L109 14 L121 41 Q169 51 172 105 Q174 143 144 165 L56 165 Q26 143 32 100Z','#485361')+
            path('M36 116 Q20 101 18 82 Q45 91 60 115 L72 151 Q43 153 36 116 M164 116 Q180 101 182 82 Q155 91 140 115 L128 151 Q157 153 164 116','#303b47')+
            path('M61 93 Q78 74 92 92 L86 108 L65 106 M139 93 Q122 74 108 92 L114 108 L135 106','#d4c16e')+eye(78,98,6)+eye(122,98,6)+
            path('M100 103 L129 126 L100 154 L71 126Z','#c3a45b')+line('M75 127 H125','#71593b',3)+band('#3b4953')));
        // 15. Moss-covered little stone golem.
        a.push(make('golem','Moss Golem',
            path('M32 65 L66 35 L134 35 L168 65 L184 126 L150 170 L50 170 L16 126Z','#919a91')+
            path('M25 83 L58 55 L103 53 L123 38 L153 50 L170 86 Q149 100 132 78 Q112 106 86 78 Q58 103 25 83Z','#6e9a59')+
            path('M45 95 L80 88 L87 111 L46 117Z','#4e6251')+path('M155 95 L120 88 L113 111 L154 117Z','#4e6251')+
            line('M56 103 L75 100 M125 100 L144 103','#d6f4a1',5)+line('M65 145 Q100 132 135 145','#57645b',4)+line('M31 127 L52 121 L59 137 M145 119 L161 130 L151 145','#646f67',3)+band('#6c796d')));
        // 16. Carnivorous plant with open jaws.
        a.push(make('flytrap','Venus Flytrap',
            leaves([-70,70],100,151,['#6da459','#83b666'],.8)+
            path('M100 110 Q41 114 23 66 Q19 28 50 20 Q86 18 100 66 Q114 18 150 20 Q181 28 177 66 Q159 114 100 110Z','#71a758')+
            path('M100 105 Q49 102 37 53 Q51 35 70 48 Q87 59 100 88 Q113 59 130 48 Q149 35 163 53 Q151 102 100 105Z','#a75569')+
            [48,67,86,114,133,152].map((x,i)=>path('M'+(x-5)+' '+(i===0||i===5?54:69)+' l10 0 -5 16Z','#fff0d1','#8a6351',1.5)).join('')+
            path('M93 106 L107 106 L116 150 L84 150Z','#5a914e')+band('#748a4e')));
        // 17. Fox with distinctive face and ears.
        a.push(make('fox','Copper Fox',
            path('M30 86 L22 24 Q53 27 76 54 Q100 46 124 54 Q147 27 178 24 L170 86 Q191 132 151 163 L100 182 L49 163 Q9 132 30 86Z','#d58a51')+
            path('M33 41 L47 77 L66 62Z','#f0c1a8')+path('M167 41 L153 77 L134 62Z','#f0c1a8')+
            path('M29 108 Q62 97 100 144 Q138 97 171 108 Q178 142 145 161 L100 177 L55 161 Q22 142 29 108Z','#f2dfb9')+
            eye(68,111,8)+eye(132,111,8)+ellipse(100,146,11,7,'#42362e')+line('M100 153 v6 M92 160 q8 6 16 0',ink,2)+band('#b77547')));
        // 18. Butterfly wings, independent markings on each wing.
        a.push(make('butterfly','Monarch Wings',
            path('M100 103 Q67 34 31 29 Q3 30 14 82 Q20 109 52 120 Q14 136 32 164 Q63 185 100 137Z','#db9850')+
            path('M100 103 Q133 34 169 29 Q197 30 186 82 Q180 109 148 120 Q186 136 168 164 Q137 185 100 137Z','#db9850')+
            path('M100 106 Q67 64 31 43 M100 115 L24 83 M100 127 L44 156 M100 106 Q133 64 169 43 M100 115 L176 83 M100 127 L156 156','none','#624c3d',5)+
            [[31,55],[43,86],[36,148],[169,55],[157,86],[164,148]].map(([x,y])=>ellipse(x,y,7,5,'#ffe9b7','none',0)).join('')+
            ellipse(100,117,13,44,'#4e4b40')+line('M96 77 Q79 48 70 50 M104 77 Q121 48 130 50',ink,4)+band('#a3804a')));
        // 19. Snail shell with a large sculpted spiral.
        a.push(make('snail','Garden Snail',
            path('M29 151 Q18 131 39 118 L61 114 Q69 134 121 133 L153 116 Q157 93 171 91 L183 117 Q193 157 163 169 L48 170Z','#98b37a')+
            line('M165 112 L156 70 M175 112 L187 78','#52714f',5)+circle(156,69,7,'#d2dca6')+circle(187,77,7,'#d2dca6')+
            circle(95,94,63,'#c4915e')+
            path('M95 149 C32 143 27 72 75 44 C126 15 163 78 137 113 C117 143 69 129 67 93 C64 63 111 54 122 84 C130 105 103 118 91 104 Q79 90 97 84','none','#79583e',7)+shine('M49 73 Q59 52 83 45')+band('#738e63')));
        // 20. Floral straw wreath with distinct daisy shapes.
        const daisy=(x,y,r)=>group(Array.from({length:6},(_,j)=>group(ellipse(0,-r*.8,r*.45,r*.63,'#f5eedb','#988c70',1.4),'rotate('+j*60+')')).join('')+circle(0,0,r*.42,'#e9b64e','#a67b3a',1.7),'translate('+x+' '+y+')');
        a.push(make('daisies','Meadow Wreath',
            ellipse(100,103,73,65,'#536d48')+ellipse(100,103,45,38,'#9b7955')+
            leaves([-75,-42,-12,22,60,92,140,185,225,270],100,103,['#739b53','#4e8154','#9aba69'],.83)+
            [[49,59,18],[88,35,16],[134,46,19],[161,81,14],[146,127,18],[91,145,17],[40,119,15]].map(p=>daisy(...p)).join('')+
            band('#b0a473')));
        // Five individually drawn material studies. More natural proportions,
        // smaller strokes, layered lighting and fine surface detail.
        const gradient=(id,stops,radial=false)=>'<defs><'+(radial?'radialGradient':'linearGradient')+' id="'+id+'" '+(radial?'cx=".32" cy=".26" r=".86"':'x1="0" y1="0" x2=".8" y2="1"')+'>'+stops.map(([o,c])=>'<stop offset="'+o+'" stop-color="'+c+'"/>').join('')+'</'+(radial?'radialGradient':'linearGradient')+'></defs>';
        // 21. Fern camouflage, individual pinnate fronds.
        let fern='';
        for(let i=0;i<7;i++){
            let frond=line('M0 0 Q-7 -45 0 -98','#738a4c',1.6);
            for(let j=0;j<10;j++){
                const y=-13-j*8,l=23-j*1.65;
                frond+=path('M-2 '+y+' Q-'+(l*.8)+' '+(y-13)+' -'+l+' '+(y-4)+' Q-'+(l*.65)+' '+(y+4)+' -2 '+y,'url(#fern)','#405b37',.65);
                frond+=path('M2 '+y+' Q'+(l*.8)+' '+(y-14)+' '+l+' '+(y-5)+' Q'+(l*.65)+' '+(y+4)+' 2 '+y,'url(#fern)','#405b37',.65);
            }
            fern+=group(frond,'translate(100 119) rotate('+(-96+i*32)+') scale('+(i%2?.94:.85)+')');
        }
        a.push(make('fern-real','Realistic · Forest Fern',
            gradient('fern',[[0,'#a8b980'],[.43,'#63874c'],[1,'#304d32']],true)+
            ellipse(100,125,65,39,'#536847','#354a33',2)+fern+
            path('M42 143 Q100 158 158 143 L154 164 Q100 178 46 164Z','#75634c','#514a38',2)+line('M48 154 Q100 166 152 154','#a89975',1.8),true));
        // 22. Straw field hat, woven concentric lines and braided band.
        let weave='';
        for(let i=0;i<16;i++){
            const r=31+i*3.1;
            weave+=ellipse(100,111,r,r*.79,'none',i%2?'#b18b54':'#f1d49a',.9);
        }
        a.push(make('straw-real','Realistic · Woven Straw Hat',
            gradient('straw',[[0,'#f5dda4'],[.38,'#caa469'],[.73,'#ad824e'],[1,'#e2bf83']],true)+
            ellipse(100,113,88,68,'url(#straw)','#86633e',2.6)+weave+
            ellipse(100,94,51,48,'url(#straw)','#987343',2)+
            Array.from({length:10},(_,i)=>ellipse(100,94,9+i*4.2,8+i*3.9,'none',i%2?'#e7c88d':'#ac8555',.7)).join('')+
            path('M50 116 Q100 140 150 116 L150 133 Q100 154 50 133Z','#594f39','#3c392e',1.6)+line('M55 126 Q100 146 145 126','#8a7858',1.5)+shine('M37 83 Q52 68 67 65'),true));
        // 23. Weathered stone covered in moss, with fine irregular fragments.
        let moss='';
        for(let i=0;i<96;i++){
            const t=i*2.39996,r=Math.sqrt(i/95)*62,x=100+Math.cos(t)*r,y=94+Math.sin(t)*r*.69;
            const c=['#516745','#718a55','#879c62','#a1b277','#405a3c'][i%5];
            moss+=ellipse(x.toFixed(1),y.toFixed(1),3+i%5,2+i%3,c,'none',0);
        }
        a.push(make('moss-real','Realistic · Moss and Stone',
            gradient('rock',[[0,'#b4b9ac'],[.4,'#92998b'],[1,'#555f56']],true)+
            path('M23 115 L38 67 L72 38 L128 36 L165 65 L181 112 L157 154 L115 174 L61 163 L30 141Z','url(#rock)','#4c584e',2.7)+
            path('M38 74 Q52 51 78 52 Q100 31 128 48 Q152 48 164 72 L155 104 Q132 111 117 95 Q92 116 67 99 Q46 113 35 94Z','#6b8254','#526747',1)+moss+
            line('M33 121 L60 113 L75 130 L67 155 M140 119 L159 124 L151 146 M92 141 L119 134 L129 149','#666f63',1.6)+
            line('M43 118 L60 115 M81 151 L100 159 M143 135 L152 130','#c3c6b7',1.5),true));
        // 24. Pinecone, overlapping scales with individually shaded tips.
        let scales='';
        for(let row=0;row<8;row++){
            const y=43+row*15,count=[3,5,6,7,7,6,5,3][row];
            for(let j=0;j<count;j++){
                const x=100+(j-(count-1)/2)*17;
                scales+=group(path('M-11 -7 Q0 -13 11 -7 L8 9 L0 15 L-8 9Z','url(#cone)','#634631',1.25)+line('M-7 -5 Q0 -8 7 -5','#d6ad75',1),'translate('+x+' '+y+')');
            }
        }
        a.push(make('pinecone-real','Realistic · Woodland Pinecone',
            gradient('cone',[[0,'#d6b184'],[.45,'#a5794e'],[1,'#694a35']],true)+
            leaves([-75,75],100,149,['#62754b','#7b8b57'],.75)+
            path('M100 19 Q147 38 164 90 Q173 141 138 165 Q100 186 62 165 Q27 141 36 90 Q53 38 100 19Z','#846043','#5b4435',2.5)+scales+
            line('M100 20 Q96 11 109 7','#745940',5),true));
        // 25. Field boonie, sewn brim, fabric camo and a small buckle.
        const camo=path('M37 91 Q53 67 69 79 L90 71 L101 95 L80 109 L52 102Z','#657650','none',0)+
            path('M106 52 L131 55 L146 78 L128 91 L115 81 L93 83 L92 65Z','#4f5c43','none',0)+
            path('M118 109 L138 99 L159 117 L163 143 L137 149 L115 134Z','#6b7953','none',0)+
            path('M62 112 L82 115 L95 140 L76 153 L48 136Z','#8f8964','none',0);
        a.push(make('boonie-real','Realistic · Field Boonie',
            gradient('fabric',[[0,'#b0a884'],[.45,'#8a8b66'],[1,'#585f47']],true)+
            ellipse(100,117,87,64,'url(#fabric)','#4c5542',2.6)+ellipse(100,117,79,56,'none','#d2c8a4',1.1)+ellipse(100,117,73,51,'none','#646c4e',1.2)+
            path('M48 115 L48 76 Q57 43 100 43 Q143 43 152 76 L152 115 Q100 148 48 115Z','url(#fabric)','#4c5542',2.2)+camo+
            path('M49 110 Q100 130 151 110 L151 126 Q100 148 49 126Z','#555c46','#414b3a',1.8)+
            '<rect x="92" y="126" width="16" height="12" rx="2" fill="#b6a36d" stroke="#484a39" stroke-width="1.5"/>'+
            Array.from({length:16},(_,i)=>line('M'+(54+i*6)+' '+(123+Math.sin(i/15*Math.PI)*13)+' l2 1','#a7a78a',.9)).join('')+
            line('M24 111 Q33 88 47 83','#cec5a1',2),true));
        return a;
    }

    // Spike Gear: original, separately composed illustrations. The shared
    // helpers only serialize drawing primitives; each concept has its own art.
    function nxSpikeArtwork(){
        const ink='#293039';
        const p=(d,f,stroke=ink,w=4.5)=>'<path d="'+d+'" fill="'+f+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
        const l=(d,c=ink,w=2.8)=>p(d,'none',c,w);
        const e=(x,y,rx,ry,f,stroke=ink,w=4)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+stroke+'" stroke-width="'+w+'"/>';
        const c=(x,y,r,f,stroke=ink,w=4)=>e(x,y,r,r,f,stroke,w);
        const g=(body,t)=>'<g transform="'+t+'">'+body+'</g>';
        const poly=(points,f,stroke=ink,w=4)=>'<polygon points="'+points+'" fill="'+f+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linejoin="round"/>';
        const grad=(id,stops,radial=false)=>'<defs><'+(radial?'radialGradient':'linearGradient')+' id="'+id+'" '+(radial?'cx=".32" cy=".24" r=".88"':'x1="0" y1="0" x2="1" y2="1"')+'>'+stops.map(([o,color])=>'<stop offset="'+o+'" stop-color="'+color+'"/>').join('')+'</'+(radial?'radialGradient':'linearGradient')+'></defs>';
        const pin=(x,y,fill='#dce5e9')=>c(x,y,3.8,fill,'#39434a',1.6)+c(x-1,y-1,1,'#fff','none',0);
        const facet=(x,y,h,w,col,light,dark,angle=0)=>g(poly('0 '+(-h)+' '+w+' -9 0 15 '+(-w)+' -9',col)+poly('0 '+(-h)+' 0 15 '+(-w)+' -9',light,'none',0)+poly('0 '+(-h)+' '+w+' -9 0 15',dark,'none',0)+l('M0 '+(-h)+' V15',col,1.8),'translate('+x+' '+y+') rotate('+angle+')');
        const a=[];
        const make=(key,label,body,realistic=false)=>{
            const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 200 200"><g transform="rotate(-90 100 100)" stroke-linejoin="round" stroke-linecap="round">'+body+'</g></svg>';
            a.push({id:'spike-'+key,label,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),realistic});
        };
        // 1. Dragon skull with branching horns and a recessed jaw.
        make('dragon-skull','Drake Skull',
            p('M48 77 Q14 53 24 16 Q37 35 66 44 L80 60 M152 77 Q186 53 176 16 Q163 35 134 44 L120 60Z','#bd9872')+
            p('M56 59 L76 32 L100 43 L124 32 L144 59 L165 86 L150 133 L130 151 L118 178 L82 178 L70 151 L50 133 L35 86Z','#e7d4ac')+
            p('M44 85 L79 72 L91 100 L75 121 L51 110Z','#4a4442')+p('M156 85 L121 72 L109 100 L125 121 L149 110Z','#4a4442')+
            p('M100 78 L85 116 L100 128 L115 116Z','#a58669')+p('M74 139 L126 139 L117 163 L108 152 L100 166 L92 152 L83 163Z','#53443c')+
            l('M74 50 L88 66 M126 50 L112 66 M51 132 L67 143 M149 132 L133 143','#9d8269',3)+
            c(68,94,5,'#e88954','none',0)+c(132,94,5,'#e88954','none',0));
        // 2. Open circular saw, alternating bevels and a recessed hub.
        let saw='';
        for(let i=0;i<13;i++){const t=i*2*Math.PI/13,r=83;
            saw+=g(p('M-10 -69 L-13 -87 L14 -72 L7 -59Z',i%2?'#b9c9cf':'#869da9')+l('M-10 -83 L7 -73','#e6f4f4',2),'translate(100 100) rotate('+i*360/13+')');}
        make('saw','Razor Disc',saw+
            c(100,100,69,'#8ba0ad')+c(100,100,53,'#344653')+c(100,100,43,'#5d7687')+
            [0,90,180,270].map(t=>g(p('M-12 -52 L12 -52 L8 -26 L-8 -26Z','#a3bbc4')+pin(0,-39),'translate(100 100) rotate('+t+')')).join('')+
            c(100,100,17,'#d0e0e2')+c(100,100,7,'#40535b')+l('M52 67 Q76 40 104 42','#e2f1f0',3));
        // 3. A thorned rose; individually curled petals.
        make('rose','Crimson Thorn',
            p('M34 151 Q5 105 27 70 Q59 104 75 119 M166 151 Q195 105 173 70 Q141 104 125 119','#426a4e')+
            p('M23 110 L9 89 L35 96 M177 110 L191 89 L165 96 M43 136 L22 132 L35 158 M157 136 L178 132 L165 158','#a9bd83')+
            p('M100 174 Q45 158 54 119 Q14 95 39 61 Q48 35 83 44 Q105 12 135 38 Q169 41 170 76 Q193 112 149 134 Q148 165 100 174Z','#a83c58')+
            p('M53 72 Q64 43 95 63 Q123 34 150 61 Q168 90 132 108 Q114 142 82 128 Q49 126 53 72Z','#da6177')+
            p('M70 87 Q80 57 112 72 Q148 75 134 105 Q109 125 89 105 Q72 101 70 87Z','#ed8e98')+
            p('M89 87 Q110 68 123 90 Q119 113 99 104Z','#84324d')+l('M60 133 Q96 155 140 126','#772d42',3)+l('M76 78 Q86 65 99 68','#ffd2c9',3));
        // 4. Frost crown with individually faceted icicles.
        make('frost','Glacier Crown',
            p('M29 142 L17 103 L50 107 L44 46 L79 72 L100 13 L121 72 L156 46 L150 107 L183 103 L171 142 L156 172 L44 172Z','#4b8aa9')+
            facet(42,130,67,16,'#7dbcd9','#d9faff','#5796b6',-29)+facet(75,128,100,19,'#95d4e4','#efffff','#5cabc8',-12)+facet(100,130,118,22,'#8bcce5','#f2ffff','#4e97bf')+
            facet(125,128,100,19,'#95d4e4','#efffff','#5cabc8',12)+facet(158,130,67,16,'#7dbcd9','#d9faff','#5796b6',29)+
            p('M32 137 Q100 157 168 137 L163 164 Q100 185 37 164Z','#648baf')+
            p('M100 137 L114 151 L100 165 L86 151Z','#eefbff')+l('M44 152 Q64 157 78 157 M122 157 Q136 157 156 152','#c8ebf3',2));
        // 5. Sea urchin, radial needles and textured purple shell.
        let needles='';
        for(let i=0;i<22;i++){const len=78+(i*13)%14,base=35+i%3*3;
            needles+=g(p('M-5 '+(-base)+' L0 '+(-len)+' L5 '+(-base+3)+'Z',i%3===0?'#dca4db':i%3===1?'#7357a3':'#9d75c2','#4b3568',1.8),'translate(100 100) rotate('+i*360/22+')');}
        make('urchin','Abyssal Urchin',needles+c(100,100,51,'#694887')+c(94,94,38,'#9672b6','none',0)+
            Array.from({length:18},(_,i)=>{const t=i*2.39996,r=Math.sqrt(i/17)*41;return c(100+Math.cos(t)*r,100+Math.sin(t)*r,3+i%3,'#c8a4d5','#684784',1.3);}).join('')+
            c(100,100,13,'#c0a0ca')+p('M94 92 L106 92 L110 105 L100 112 L90 105Z','#4e365c'));
        // 6. Scorpion, asymmetrical raised tail and pincers.
        make('scorpion','Sand Scorpion',
            p('M118 73 Q164 76 175 43 Q181 24 161 17 L148 29 Q166 32 158 46 Q150 58 122 48Z','#b07b4f')+
            p('M157 22 L165 8 L183 16 L174 36Z','#8a513c')+
            [[40,100,19,82],[40,122,15,115],[50,145,26,162],[149,100,179,82],[149,122,184,116],[143,143,171,166]].map(([x,y,u,v])=>l('M'+x+' '+y+' L'+u+' '+v,'#79543f',8)).join('')+
            e(100,112,54,57,'#ba8a57')+
            [74,94,114,134].map(y=>p('M53 '+y+' Q100 '+(y+19)+' 147 '+y+' L141 '+(y+17)+' Q100 '+(y+33)+' 59 '+(y+17)+'Z','#d4a36a','#79543f',2.4)).join('')+
            p('M64 77 Q28 47 17 61 L15 88 L34 100 L48 78 L63 96Z','#d8a16b')+
            p('M136 77 Q172 47 183 61 L185 88 L166 100 L152 78 L137 96Z','#d8a16b')+
            c(87,82,5,'#342b29','none',0)+c(113,82,5,'#342b29','none',0));
        // 7. A single horned rhinoceros beetle.
        make('rhino-beetle','Titan Beetle',
            p('M78 64 Q69 37 88 22 L101 9 L114 23 L104 38 L124 63Z','#41484d')+
            p('M73 56 L52 29 L43 36 L58 74 M127 56 L148 29 L157 36 L142 74','#788277')+
            [[48,73,18,59],[36,106,11,101],[48,137,19,156],[152,73,182,59],[164,106,189,101],[152,137,181,156]].map(([x,y,u,v])=>l('M'+x+' '+y+' L'+u+' '+v,'#353f3c',9)).join('')+
            e(100,70,43,33,'#48574f')+e(100,121,63,60,'#2c685c')+
            p('M100 63 Q39 79 42 129 Q47 164 94 181 L100 110Z','#55917d')+
            p('M100 63 Q161 79 158 129 Q153 164 106 181 L100 110Z','#3c756b')+
            l('M100 66 V178','#233d3a',5)+l('M53 104 Q66 78 86 76','#9bcdb1',4)+l('M136 105 Q147 130 134 150','#70a897',2.5));
        // 8. Volcano with lava fissures, a crater and sparks.
        make('volcano','Molten Caldera',
            p('M23 155 L40 123 L48 89 L73 74 L84 43 L115 43 L133 73 L152 90 L164 127 L177 155 Q100 189 23 155Z','#54454a')+
            e(100,47,24,13,'#ef7842','#714447',3.5)+e(100,47,15,6,'#ffd57b','none',0)+
            p('M83 47 L73 86 L88 97 L65 126 L69 140 L51 158 L78 145 L80 124 L103 102 L99 81 L112 48Z','#f0a04e','#6b4847',2)+
            p('M113 53 L116 87 L141 105 L129 121 L147 156 L155 151 L143 119 L153 103 L130 83Z','#dc6144','none',0)+
            l('M83 57 L81 85 L94 96 L74 124','#ffe294',4)+l('M31 154 L57 161 M93 168 L117 165 M153 158 L168 153','#827077',3)+
            p('M61 38 L53 15 L70 28Z','#ef9c54','#c46242',2)+p('M121 26 L136 8 L135 31Z','#ffc56b','#d66d43',2)+c(146,46,5,'#faad57','none',0));
        // 9. Samurai kabuto, crescent crest, articulated neck guard.
        make('kabuto','Crimson Kabuto',
            p('M31 86 Q31 34 100 35 Q169 34 169 86 L161 137 L39 137Z','#454650')+
            p('M100 52 Q65 62 25 26 Q45 71 80 81 L100 75 L120 81 Q155 71 175 26 Q135 62 100 52Z','#e4b259','#785435',3.5)+
            p('M100 25 L112 46 L100 64 L88 46Z','#f5d384')+
            [0,1,2].map(i=>p('M29 '+(105+i*19)+' Q100 '+(120+i*19)+' 171 '+(105+i*19)+' L164 '+(124+i*19)+' Q100 '+(143+i*19)+' 36 '+(124+i*19)+'Z',i%2?'#6d3843':'#b14b4f')).join('')+
            p('M59 96 L141 96 L145 129 L125 153 L75 153 L55 129Z','#313b42')+
            l('M68 113 L88 116 M112 116 L132 113','#e5b763',4)+l('M88 138 H112','#b6c1bd',4)+pin(100,80,'#ebc16b'));
        // 10. Cursed lantern with an ornate wrought-iron cage.
        make('lantern','Witchfire Lantern',
            p('M75 35 L79 19 Q100 6 121 19 L125 35Z','#55516b')+
            p('M45 62 L29 37 L65 48 L100 25 L135 48 L171 37 L155 62Z','#645c79')+
            p('M46 66 L154 66 L165 147 L140 174 L60 174 L35 147Z','#354350')+
            p('M61 78 L139 78 L150 145 L130 158 L70 158 L50 145Z','#506e60')+
            p('M100 149 Q63 129 82 102 Q83 124 98 118 Q118 95 105 81 Q145 107 126 137 Q117 151 100 149Z','#95e9b3','#3d8b73',2.5)+
            p('M100 144 Q86 128 103 110 Q118 126 100 144Z','#f1ffce','none',0)+
            l('M59 75 L72 162 M141 75 L128 162 M100 70 V166','#322f45',6)+
            p('M38 151 L65 164 L135 164 L162 151 L151 178 L49 178Z','#69617a')+pin(100,62,'#d3b6ed'));
        // 11. Barbed thorn vine arranged in an irregular spiral.
        let vineThorns='';
        for(const [x,y,t] of [[43,48,-55],[84,29,-5],[141,37,48],[169,80,85],[165,133,130],[123,170,170],[68,164,215],[30,122,260],[37,83,290],[86,122,130],[129,89,55]]){
            vineThorns+=g(p('M-10 5 Q-11 -7 0 -29 Q12 -10 8 6Z','#b7c58c','#466344',2.5)+l('M0 -22 L1 -2','#e1e4af',1.6),'translate('+x+' '+y+') rotate('+t+')');}
        make('thorn-vine','Briar Spiral',
            p('M99 175 C29 182 6 103 35 57 C65 7 147 12 169 65 C195 127 143 163 99 143 C62 128 63 77 104 72 C133 69 147 101 123 116 C107 125 91 113 95 100','none','#344c3b',21)+
            l('M99 175 C29 182 6 103 35 57 C65 7 147 12 169 65 C195 127 143 163 99 143 C62 128 63 77 104 72 C133 69 147 101 123 116 C107 125 91 113 95 100','#699060',13)+vineThorns+
            l('M41 63 Q63 35 91 32 M151 124 Q165 106 159 88','#a1b77a',3));
        // 12. Mechanical spider, eight jointed arms and amber sensor.
        let legs='';
        for(const [x,y,ux,uy,vx,vy] of [[63,66,34,41,12,53],[51,88,24,75,8,88],[51,112,24,125,8,112],[63,134,34,159,12,147],[137,66,166,41,188,53],[149,88,176,75,192,88],[149,112,176,125,192,112],[137,134,166,159,188,147]]){
            legs+=l('M'+x+' '+y+' L'+ux+' '+uy+' L'+vx+' '+vy,'#343c4b',11)+l('M'+x+' '+y+' L'+ux+' '+uy,'#94a9bb',5)+pin(ux,uy,'#e5b968')+
                poly(vx+','+vy+' '+(vx+(vx<100?13:-13))+','+(vy-8)+' '+(vx+(vx<100?8:-8))+','+(vy+8),'#a6bac6','#343c4b',2);
        }
        make('mech-spider','Arachne Unit',legs+
            p('M100 32 L141 57 L154 105 L135 150 L100 174 L65 150 L46 105 L59 57Z','#627a91')+
            p('M100 44 L127 64 L138 107 L117 145 L83 145 L62 107 L73 64Z','#3c5267')+
            p('M68 85 L132 85 L139 106 L126 121 L74 121 L61 106Z','#232f41')+
            e(100,103,23,11,'#ebaa56','#6b4c3b',2)+e(94,100,10,3.5,'#fff4c4','none',0)+
            l('M79 55 L91 74 M121 55 L109 74','#bed5df',3)+pin(100,153,'#d8dee8'));
        // 13. Deep-sea angler fish with lure and triangular teeth.
        make('angler','Abyss Angler',
            p('M40 107 L10 82 L13 135 L43 124 M150 80 L177 51 L168 97 M153 125 L182 145 L164 117','#537887')+
            p('M44 54 Q100 26 148 63 Q184 86 169 138 Q145 180 89 174 Q35 172 28 125 Q12 84 44 54Z','#477181')+
            p('M45 109 Q81 78 153 94 Q168 129 135 153 Q86 176 45 147Z','#263a49')+
            [[55,108],[75,99],[96,95],[117,94],[137,98]].map(([x,y])=>p('M'+(x-7)+' '+y+' h14 l-7 18Z','#e8e4c6','#62717a',1.7)).join('')+
            [[64,148],[87,155],[110,153],[133,143]].map(([x,y])=>p('M'+(x-7)+' '+y+' h14 l-7 -16Z','#e8e4c6','#62717a',1.7)).join('')+
            l('M93 48 Q74 6 121 13 Q142 16 145 38','#446477',5)+c(145,38,12,'#b1e6b1','#4d8c83',2.5)+c(142,35,5,'#e8ffde','none',0)+
            c(58,79,15,'#afdbbf')+c(62,81,6,'#273b48','none',0)+l('M130 67 L146 80','#8fb6bd',3));
        // 14. Celestial comet, streaked asymmetric fire and rock.
        make('comet','Comet Breaker',
            p('M42 139 Q12 115 24 77 L8 48 L59 66 L45 14 L92 42 L123 10 L135 44 L179 29 L162 78 Q196 133 156 163 Q97 193 42 139Z','#d16c52')+
            p('M45 126 Q24 92 59 83 L48 44 L91 70 L117 32 L126 67 L165 52 L145 87 Q177 124 148 151 Q98 179 45 126Z','#f6a253')+
            p('M62 88 L99 66 L138 86 L157 126 L133 160 L86 169 L48 141 L45 110Z','#65566c')+
            poly('62,88 99,66 107,114 45,110','#96849a','none',0)+poly('107,114 138,86 157,126 133,160','#4d435b','none',0)+
            poly('45,110 107,114 86,169 48,141','#79677c','none',0)+
            l('M100 72 L107 114 L84 139 M107 114 L142 108 L153 126','#f4ac6c',4)+l('M70 91 L90 79','#c7b1b8',3));
        // 15. A spiked tortoise shell with overlapping polygonal plates.
        const shellTile=(x,y,t)=>g(poly('0,-24 22,-11 22,11 0,24 -22,11 -22,-11','#658a63','#3c594c',3)+poly('0,-18 9,-3 0,11 -9,-3','#c1cc87','#5b7955',2)+l('M0 -17 L0 10','#e3e1a3',1.4),'translate('+x+' '+y+') rotate('+t+')');
        make('turtle','Ironback Tortoise',
            p('M39 54 L24 36 L43 24 L64 52 M161 54 L176 36 L157 24 L136 52 M37 144 L19 164 L39 176 L62 151 M163 144 L181 164 L161 176 L138 151','#687f62')+
            p('M20 105 L13 77 L40 84 M180 105 L187 77 L160 84 M100 175 L88 191 L112 185Z','#afbd82')+
            e(100,102,76,73,'#476b55')+
            [[100,55,0],[61,83,-12],[139,83,12],[100,103,0],[61,130,12],[139,130,-12],[100,151,0]].map(v=>shellTile(...v)).join('')+
            p('M76 38 Q79 13 100 11 Q121 13 124 38 L113 48 L87 48Z','#85a276')+c(90,28,3.5,ink,'none',0)+c(110,28,3.5,ink,'none',0)+
            l('M39 113 Q47 151 78 166 M122 166 Q153 151 161 113','#9fae7d',3));
        // 16. Stained-glass cathedral shards and leaded panes.
        make('cathedral','Cathedral Glass',
            p('M21 161 L21 85 L43 54 L59 85 L59 46 L100 10 L141 46 L141 85 L157 54 L179 85 L179 161 L149 181 L51 181Z','#495267')+
            poly('100,22 132,56 100,81 68,56','#8dc5db','#39485c',3)+poly('68,56 100,81 70,118 62,86','#b77ebb','#39485c',3)+
            poly('132,56 100,81 130,118 138,86','#e5b16b','#39485c',3)+poly('100,81 130,118 100,153 70,118','#6facc6','#39485c',3)+
            poly('43,65 57,93 43,133 28,107','#d38d97','#39485c',3)+poly('157,65 143,93 157,133 172,107','#91c9a4','#39485c',3)+
            poly('43,133 60,114 75,164 52,170','#e1c47b','#39485c',3)+poly('157,133 140,114 125,164 148,170','#b895d3','#39485c',3)+
            c(100,119,15,'#f3d9a8','#485467',3)+p('M100 108 L103 116 L112 119 L103 122 L100 130 L97 122 L88 119 L97 116Z','#fff1d2','none',0)+l('M100 32 L85 49 M35 105 L42 84','#eff9e8',2.5));
        // 17. Lightning coil, split arcs and toroidal copper windings.
        let coil='';
        for(let i=0;i<12;i++)coil+=g(p('M-8 -64 Q0 -70 8 -64 L8 -42 Q0 -38 -8 -42Z','#c78c66','#644d47',2)+l('M-5 -62 V-45','#f4c18a',2),'translate(100 100) rotate('+i*30+')');
        make('coil','Storm Reactor',
            p('M35 104 L13 81 L39 73 L29 39 L65 51 L76 12 L97 40 L125 10 L130 47 L170 31 L156 69 L188 82 L165 104Z','#8fc7e1','#477a9f',2.5)+
            c(100,100,70,'#4e6074')+coil+c(100,100,39,'#30465c')+
            p('M107 64 L78 104 L97 104 L89 136 L126 91 L105 91Z','#ecfaff','#79b6dd',3)+
            l('M29 116 L13 133 L35 140 L25 157 M171 116 L187 133 L165 140 L175 157','#a9eaff',4)+pin(100,169,'#eac88d'));
        // 18. An armored crab, pincers with uneven teeth.
        make('crab','Ember Crab',
            [[46,99,15,81],[41,124,11,126],[55,151,28,172],[154,99,185,81],[159,124,189,126],[145,151,172,172]].map(([x,y,u,v])=>l('M'+x+' '+y+' L'+u+' '+v,'#8b4e45',10)).join('')+
            p('M61 79 Q26 73 18 42 Q19 21 41 19 L54 43 L41 56 L66 56 L74 74Z','#d78263')+
            p('M139 79 Q174 73 182 42 Q181 21 159 19 L146 43 L159 56 L134 56 L126 74Z','#d78263')+
            p('M32 96 Q47 57 100 54 Q153 57 168 96 L174 131 Q159 171 100 179 Q41 171 26 131Z','#b7564e')+
            p('M43 103 Q67 74 100 75 Q133 74 157 103 L141 147 Q100 162 59 147Z','#e38d69')+
            [[46,94],[77,78],[123,78],[154,94]].map(([x,y])=>p('M'+(x-8)+' '+y+' L'+x+' '+(y-14)+' L'+(x+8)+' '+y+'Z','#f5c090','#8d5148',2)).join('')+
            e(82,119,10,13,'#f5d4a0')+e(118,119,10,13,'#f5d4a0')+c(82,120,4,ink,'none',0)+c(118,120,4,ink,'none',0)+l('M89 145 Q100 150 111 145','#6b413b',3));
        // 19. Black knight, crest and cross-shaped visor.
        make('knight','Obsidian Paladin',
            p('M32 82 L20 30 L57 57 L71 36 L100 25 L129 36 L143 57 L180 30 L168 82 L171 131 L143 173 L57 173 L29 131Z','#424754')+
            p('M100 22 L83 4 L117 4Z','#b85960')+
            p('M44 84 L100 63 L156 84 L153 140 L131 162 L69 162 L47 140Z','#737c8c')+
            p('M54 97 L146 97 L141 112 L112 112 L112 149 L88 149 L88 112 L59 112Z','#242b39')+
            l('M63 103 H137','#b37e88',3)+l('M100 73 V94 M53 133 L69 151 M147 133 L131 151','#bfc9cf',3)+
            p('M37 78 L62 65 L57 85 L37 95 M163 78 L138 65 L143 85 L163 95','#a9a9b5')+pin(100,157,'#c3a97b'));
        // 20. Shattered porcelain mask, fragmented outline and gilded repair.
        make('kintsugi','Shattered Oni',
            p('M33 78 L24 18 L66 52 L87 42 L100 18 L112 43 L134 51 L176 18 L165 78 L181 112 L162 148 L140 157 L121 180 L101 169 L80 180 L60 157 L38 148 L19 112Z','#efe2cc','#52495a',4.5)+
            p('M40 95 L80 76 L92 103 L77 119 L47 111Z','#4e3b51')+p('M160 95 L120 76 L108 103 L123 119 L153 111Z','#4e3b51')+
            l('M49 103 L76 98 M124 98 L151 103','#d45f75',4)+
            p('M100 86 L86 120 L100 133 L114 120Z','#c9ada4')+
            p('M67 143 Q100 132 133 143 L121 160 L79 160Z','#554153')+
            p('M75 143 L84 158 L92 143 M108 143 L116 158 L125 143','#f8edda','#665163',1.8)+
            l('M33 57 L54 75 L43 92 L59 123 L49 147 M124 47 L117 69 L139 81 L135 122 L151 141 M100 18 L96 55 L111 68','#bf914b',3.4)+l('M65 61 L81 56 M140 62 L126 56','#fff8ec',3));
        // 21. Material study: steel helmet, forged conical studs, rivets, scratches.
        const steelStud=(x,y,angle,len)=>g(p('M-10 0 L0 '+(-len)+' L10 0Z','url(#steel)','#4e5864',1.7)+l('M0 '+(-len+4)+' L-5 -2','#e3e9ee',1.1)+e(0,0,12,5,'#87919c','#414b55',1.5),'translate('+x+' '+y+') rotate('+angle+')');
        let scratches='';
        for(let i=0;i<35;i++){const x=46+(i*37)%109,y=53+(i*19)%106;scratches+=l('M'+x+' '+y+' l'+(4+i%9)+' '+(-1-i%4),i%2?'#dbe1e3':'#65707b',.65);}
        make('steel-real','Realistic · Forged Steel Helm',
            grad('steel',[[0,'#e1e5e8'],[.25,'#a8b0b7'],[.48,'#68747e'],[.64,'#bac2c8'],[1,'#505d68']])+grad('dome',[[0,'#dce1e2'],[.37,'#a4aeb5'],[1,'#4a5661']],true)+
            steelStud(42,83,-48,42)+steelStud(158,83,48,42)+steelStud(67,50,-23,34)+steelStud(133,50,23,34)+steelStud(100,42,0,35)+
            p('M27 109 Q27 45 100 39 Q173 45 173 109 L164 151 Q100 185 36 151Z','url(#dome)','#414a54',2.8)+
            scratches+l('M100 41 V157','#697782',2)+l('M101 43 V156','#c6cfd3',1.2)+
            p('M29 126 Q100 149 171 126 L166 155 Q100 180 34 155Z','url(#steel)','#404b55',2.1)+
            [45,68,100,132,155].map((x,i)=>pin(x,148+(i===2?10:4),'#cdd3d5')).join('')+l('M44 80 Q57 57 77 54','#e7ecec',2.2),true);
        // 22. Natural black obsidian, sharp conchoidal fracture faces.
        let obsidian='';
        const stones=[[47,116,76,19,-34],[74,115,98,20,-16],[102,121,113,26,4],[131,127,81,21,24],[155,132,63,16,42]];
        for(const [x,y,h,w,t] of stones){
            obsidian+=g(p('M0 '+(-h)+' L'+w+' -18 L'+Math.round(w*.7)+' 21 L-'+Math.round(w*.65)+' 27 L-'+w+' -13Z','url(#obsidian)','#22242b',1.7)+
                p('M0 '+(-h)+' L-5 -24 L-'+w+' -13 L-'+Math.round(w*.65)+' 27Z','#59616e','none',0)+p('M-5 -24 L'+w+' -18 L'+Math.round(w*.7)+' 21 L0 4Z','#272d39','none',0)+
                l('M-5 -24 Q4 -12 0 4 Q-4 14 -14 18','#8995a0',1)+l('M0 '+(-h+5)+' L-6 -28','#bac4ca',1.1),'translate('+x+' '+y+') rotate('+t+')');
        }
        make('obsidian-real','Realistic · Knapped Obsidian',
            grad('obsidian',[[0,'#9b9ba4'],[.28,'#4e515d'],[.58,'#292d38'],[1,'#171a22']])+obsidian+
            p('M36 144 L63 139 L86 149 L118 140 L144 145 L166 137 L159 165 L132 177 L68 173 L42 162Z','#303641','#242833',2.5)+
            l('M47 151 L70 160 L95 155 M110 158 L139 153 L157 145','#727a86',1.7),true);
        // 23. Natural horn-and-bone headpiece; fine ivory growth lines.
        const horn=(flip)=>g(p('M65 79 Q26 74 20 39 Q17 17 35 9 Q30 34 52 47 Q68 51 77 66Z','url(#ivory)','#8a7965',2)+
            [0,1,2,3,4,5].map(i=>l('M'+(27+i*5)+' '+(26+i*7)+' q9 6 15 1','#ac9678',1.2)).join('')+
            l('M28 17 Q22 40 42 54','#f4ead1',1.6),flip?'translate(200 0) scale(-1 1)':'translate(0 0)');
        make('bone-real','Realistic · Carved Horn and Bone',
            grad('ivory',[[0,'#f5ebd6'],[.35,'#d5c2a1'],[.75,'#ad9878'],[1,'#8e775f']],true)+horn(false)+horn(true)+
            p('M54 58 L80 43 L120 43 L146 58 L166 93 L156 129 L128 146 L119 174 L81 174 L72 146 L44 129 L34 93Z','url(#ivory)','#89745e',2.3)+
            p('M48 91 Q68 72 87 90 L85 112 L68 123 L50 111Z','#6e6051','#8a775f',2)+p('M152 91 Q132 72 113 90 L115 112 L132 123 L150 111Z','#6e6051','#8a775f',2)+
            p('M100 88 L87 124 L100 134 L113 124Z','#ad977a','#8e7a63',1.4)+
            Array.from({length:7},(_,i)=>p('M'+(78+i*6)+' 145 l4 1 1 17 -6 -1Z','#d5c2a1','#9a8265',1)).join('')+
            l('M79 49 L75 69 L84 78 M133 57 L124 73 L128 86 M47 123 L66 136 M154 123 L134 136','#aa987c',1.35)+l('M63 68 Q75 58 88 57','#f5e7cc',2),true);
        // 24. A genuine looking spiny shell; calcium ridges and muted color.
        let shellSpines='';
        for(const [t,len] of [[-102,27],[-76,34],[-50,37],[-24,41],[4,43],[31,38],[60,31],[88,28],[118,24],[150,22],[178,20]]){
            shellSpines+=g(p('M-10 -54 Q-8 '+(-58-len*.5)+' 0 '+(-54-len)+' Q9 '+(-58-len*.45)+' 10 -54Z','url(#shell)','#93785e',1.4)+l('M0 '+(-53-len+6)+' L0 -53','#f3e5c4',1),'translate(100 105) rotate('+t+')');}
        make('shell-real','Realistic · Thorny Murex Shell',
            grad('shell',[[0,'#f2dfbe'],[.32,'#d4b28b'],[.65,'#ae8264'],[1,'#886a55']],true)+shellSpines+
            p('M33 104 Q32 54 82 40 Q135 20 162 67 Q187 115 150 151 L129 184 L89 181 L78 154 Q36 148 33 104Z','url(#shell)','#876c56',2.5)+
            p('M93 86 Q129 77 147 104 Q155 130 129 147 L112 171 L95 168 L88 142 Q71 125 93 86Z','#96705d','#7d604e',1.8)+
            p('M99 94 Q127 83 137 107 Q145 126 122 141 L110 164 L103 161 L99 139 Q84 122 99 94Z','#e0bc99','#b0876d',1.4)+
            Array.from({length:17},(_,i)=>l('M'+(40+i*1.6)+' '+(74+i*4.1)+' Q'+(80+i*1.1)+' '+(38+i*5.2)+' '+(148-i*1.2)+' '+(71+i*4.3),i%2?'#b38b6d':'#efd4ad',.85)).join('')+
            l('M54 76 Q76 52 104 52','#fff0d4',2.2),true);
        // 25. Weathered leather spiked cap, embroidered seams and forged studs.
        const leatherSpike=(x,y,t,h)=>g(p('M-7 0 L0 '+(-h)+' L7 0Z','url(#brass)','#605c55',1.5)+e(0,0,9,3.5,'#a4916d','#564e42',1.4)+l('M0 '+(-h+3)+' L-3 -1','#e6d6ad',1),'translate('+x+' '+y+') rotate('+t+')');
        let grain='';
        for(let i=0;i<75;i++){const t=i*2.39996,r=Math.sqrt(i/74)*59,x=100+Math.cos(t)*r,y=99+Math.sin(t)*r*.69;grain+=l('M'+x.toFixed(1)+' '+y.toFixed(1)+' l'+(1+i%3)+' '+(i%2?1.2:-1),'#b6a08b',.55);}
        make('leather-real','Realistic · Riveted Leather',
            grad('leather',[[0,'#a38c77'],[.38,'#776151'],[1,'#453b37']],true)+grad('brass',[[0,'#e7d8b3'],[.35,'#b9a376'],[.7,'#75664d'],[1,'#514c40']])+
            [ [42,80,-53,34],[66,51,-25,38],[100,40,0,39],[134,51,25,38],[158,80,53,34] ].map(v=>leatherSpike(...v)).join('')+
            p('M28 113 Q30 54 100 39 Q170 54 172 113 L163 155 Q100 184 37 155Z','url(#leather)','#483c34',2.6)+grain+
            l('M100 42 Q91 90 100 150','#c2ad92',1.5)+l('M103 44 Q96 94 103 149','#4d4036',1.3)+
            p('M29 123 Q100 147 171 123 L164 155 Q100 178 36 155Z','#54463c','#433830',2)+
            Array.from({length:17},(_,i)=>{const x=37+i*7.9,y=139+Math.sin(i/16*Math.PI)*15;return l('M'+x+' '+y+' l3 2','#b79d80',1.2);}).join('')+
            [46,71,100,129,154].map((x,i)=>pin(x,133+(i===2?12:5),'#c8b58c')).join('')+l('M45 84 Q61 60 80 57','#c2a98d',2),true);
        return a;
    }

    // Crystal Gear: protective headwear drawn as compact overhead game sprites.
    // Flat fills, dark rounded outlines and only one broad shaded plane.
    function nxCrystalArtwork(){
        const ink='#303438';
        const p=(d,f,w=4)=>'<path d="'+d+'" fill="'+f+'" stroke="'+ink+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
        const flat=(d,f)=>'<path d="'+d+'" fill="'+f+'"/>';
        const e=(x,y,rx,ry,f,w=4)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+ink+'" stroke-width="'+w+'"/>';
        const l=(d,w=3)=>p(d,'none',w);
        const a=[];
        const make=(key,label,body,realistic=false)=>{
            // Facing down in drawing coordinates; same native rotation
            // convention as the existing Bush and Spike gear sprites.
            const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 200 200"><g transform="rotate(-90 100 100) translate(0 0) scale(2)" stroke-linecap="round" stroke-linejoin="round">'+body+'</g></svg>';
            a.push({id:'crystal-'+key,label,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),realistic});
        };
        // Characterful protective hats, using the supplied Bush/Spike/Winter
        // examples as visual references: thick dark ink, broad facial features,
        // warm muted colors, readable silhouette and a hat opening where apt.
        const dot=(x,y,r,f)=>flat('M'+(x-r)+' '+y+' a'+r+' '+r+' 0 1 0 '+(2*r)+' 0 a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0Z',f);
        const eye=(x,y,r=5)=>dot(x,y,r,'#293337')+dot(x-1.3,y-1.5,1.35,'#f8f2dc');
        const pupil=(x,y)=>eye(x,y,4.6);
        const line=(d,col,w=2)=>'<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
        // 1. Bear-shaped padded headgear, rounded ears and soft muzzle.
        make('guard-bear','Grizzly Guard',
            e(23,24,13,14,'#8e6d52')+e(77,24,13,14,'#8e6d52')+
            e(23,24,6,7,'#c9a580',2.8)+e(77,24,6,7,'#c9a580',2.8)+
            p('M14 43 Q17 17 50 16 Q83 17 86 43 L83 73 Q50 88 17 73Z','#a78561')+
            p('M35 41 Q50 35 65 41 L75 62 Q71 78 50 78 Q29 78 25 62Z','#e7c9a0',3)+
            pupil(34,39)+pupil(66,39)+p('M42 54 Q50 48 58 54 L54 61 H46Z','#3c3833',2.8)+
            l('M50 61 V66 M43 68 Q50 72 57 68',2.4)+p('M16 73 Q50 82 84 73 L82 84 Q50 93 18 84Z','#775b47',3.5));
        // 2. Rhino hide and blunt horn, a wide protective facial plate.
        make('guard-rhino','Rhino Hide',
            p('M24 28 L14 12 Q31 11 38 29 M76 28 L86 12 Q69 11 62 29','#849294')+
            p('M50 15 Q80 15 87 39 L84 69 Q50 90 16 69 L13 39 Q20 15 50 15Z','#86989c')+
            p('M22 48 Q50 36 78 48 L82 68 Q50 82 18 68Z','#adb8b4',3.4)+
            p('M41 49 Q35 27 50 9 Q65 27 59 49 Q50 54 41 49Z','#e4d8bc',3.5)+
            eye(29,40)+eye(71,40)+e(39,64,3,2,'#53666a',1.8)+e(61,64,3,2,'#53666a',1.8)+
            p('M16 72 Q50 80 84 72 L82 84 Q50 92 18 84Z','#697e84',3.5));
        // 3. Pangolin face in a fan of large overlapping protective scales.
        make('guard-pangolin','Pangolin',
            p('M50 5 L63 19 L80 13 L80 31 L93 38 L86 54 L91 69 L72 86 L50 92 L28 86 L9 69 L14 54 L7 38 L20 31 L20 13 L37 19Z','#9c8461')+
            p('M30 15 Q50 10 70 15 L75 34 L50 48 L25 34Z','#c7ad7b',3.3)+
            p('M12 38 L30 31 L44 48 L33 66 L14 57Z','#b89c70',3.3)+
            p('M88 38 L70 31 L56 48 L67 66 L86 57Z','#b89c70',3.3)+
            p('M29 52 Q50 40 71 52 L65 70 L50 81 L35 70Z','#e5cda0',3.5)+
            pupil(39,57)+pupil(61,57)+dot(50,72,3.8,'#413c35')+
            line('M23 77 Q50 88 77 77','#79674f',3));
        // 4. Round defensive crab, its huge claws are protective side plates.
        make('guard-crab','Shield Crab',
            p('M25 42 Q5 42 5 25 Q8 11 23 10 L31 19 L21 27 L34 31 L34 44Z','#be7960')+
            p('M75 42 Q95 42 95 25 Q92 11 77 10 L69 19 L79 27 L66 31 L66 44Z','#be7960')+
            p('M21 45 L9 58 L20 65 L11 77 L29 82 M79 45 L91 58 L80 65 L89 77 L71 82','#a15e54',3.7)+
            p('M17 51 Q20 25 50 25 Q80 25 83 51 L80 72 Q50 91 20 72Z','#c58268')+
            p('M30 42 Q50 30 70 42 L73 63 Q50 77 27 63Z','#e7ae80',3.5)+
            e(37,48,8,7,'#efe0b6',3)+e(63,48,8,7,'#efe0b6',3)+pupil(37,48)+pupil(63,48)+
            line('M44 62 Q50 65 56 62','#7c4c48',2.5));
        // 5. Frog knight: a rounded helmet, bulging eyes and a steel chin rim.
        make('guard-frog','Frog Knight',
            e(27,25,15,16,'#748e65')+e(73,25,15,16,'#748e65')+
            p('M15 43 Q15 20 50 20 Q85 20 85 43 L87 65 Q50 84 13 65Z','#819c71')+
            e(29,28,10,10,'#e1ddaa',3)+e(71,28,10,10,'#e1ddaa',3)+eye(29,29,5.6)+eye(71,29,5.6)+
            p('M24 50 Q50 39 76 50 L77 62 Q50 71 23 62Z','#c2ce92',3)+
            line('M36 55 Q50 60 64 55','#53684b',2.6)+
            p('M14 66 Q50 76 86 66 L82 83 Q50 93 18 83Z','#8b9b9c',3.5));
        // 6. A sturdy little stone guardian with mossy brows and a square jaw.
        make('guard-golem','Moss Golem',
            p('M17 23 L36 11 L64 11 L83 23 L90 49 L82 78 L65 88 H35 L18 78 L10 49Z','#92998c')+
            p('M16 27 L36 15 L46 23 L40 37 L21 42Z','#6e9363',3)+
            p('M84 27 L64 15 L54 23 L60 37 L79 42Z','#6e9363',3)+
            p('M23 43 L42 39 L44 53 L26 57Z','#3b4543',3)+
            p('M77 43 L58 39 L56 53 L74 57Z','#3b4543',3)+
            flat('M29 45 L40 44 L39 49 L30 51Z','#c4d28a')+
            flat('M71 45 L60 44 L61 49 L70 51Z','#c4d28a')+
            p('M34 65 L50 58 L66 65 L64 76 H36Z','#b7bcb0',3)+
            l('M43 69 H57',2.6)+line('M20 61 L27 71 M80 61 L73 71','#686f66',3));
        // 7. A diving bell with wide glass and thick rubber rim.
        make('guard-diver','Deep Diver',
            p('M14 28 Q50 3 86 28 L90 63 L80 81 Q50 94 20 81 L10 63Z','#b89766')+
            p('M9 35 H20 V66 H9 Q4 51 9 35Z','#806b4e',3)+
            p('M91 35 H80 V66 H91 Q96 51 91 35Z','#806b4e',3)+
            e(50,46,29,27,'#594e43',3.4)+e(50,46,23,21,'#789ba4',3)+
            line('M36 35 Q43 28 51 29','#c0d8d6',4)+
            p('M20 73 Q50 82 80 73 L78 85 Q50 94 22 85Z','#92754e',3)+
            dot(25,27,2.4,'#e2cb92')+dot(75,27,2.4,'#e2cb92'));
        // 8. Thick padded quilted hood with a curious animal-like face.
        make('guard-mammoth','Mammoth Hood',
            e(20,33,15,24,'#927b6b')+e(80,33,15,24,'#927b6b')+
            p('M24 21 Q50 8 76 21 L84 54 L76 77 Q50 91 24 77 L16 54Z','#aa9380')+
            p('M29 35 Q50 24 71 35 L74 61 L50 75 L26 61Z','#c6ac92',3.4)+
            p('M24 55 Q10 67 19 85 Q29 84 35 66Z','#eee1c1',3)+
            p('M76 55 Q90 67 81 85 Q71 84 65 66Z','#eee1c1',3)+
            eye(36,43)+eye(64,43)+p('M44 49 Q50 45 56 49 L57 73 Q56 85 45 83 L40 76 L44 72Z','#aa9380',3)+
            line('M46 63 L54 63 M46 70 L54 70','#75685e',2.2));
        // 9. A cartoon tortoise with a central hexagonal shell and tiny head.
        make('guard-tortoise','Tortoise',
            p('M39 22 Q36 9 50 8 Q64 9 61 22Z','#a7b57b')+
            p('M21 28 L9 25 L6 36 L19 45 M79 28 L91 25 L94 36 L81 45 M20 66 L10 75 L19 85 L33 77 M80 66 L90 75 L81 85 L67 77','#a7b57b',3.5)+
            e(50,53,36,35,'#6f875e')+
            p('M50 27 L68 39 L68 60 L50 74 L32 60 L32 39Z','#a9b97c',3.5)+
            l('M50 27 V19 M32 39 L18 32 M68 39 L82 32 M32 60 L19 70 M68 60 L81 70 M50 74 V88',3)+
            eye(46,15,2.5)+eye(54,15,2.5));
        // 10. A wide samurai mask with a curved crest, distinct from Spike Gear.
        make('guard-shogun','Jade Shogun',
            p('M14 39 Q50 16 86 39 L88 70 L79 88 H21 L12 70Z','#46534c')+
            p('M14 58 Q50 67 86 58 L84 70 Q50 79 16 70Z','#78936f',3)+
            p('M18 72 Q50 81 82 72 L79 86 Q50 94 21 86Z','#5a7860',3)+
            p('M13 13 Q31 39 50 31 Q69 39 87 13 Q80 46 50 51 Q20 46 13 13Z','#d4b366',3.6)+
            p('M30 46 L70 46 L76 68 L64 79 H36 L24 68Z','#3d4846',3.5)+
            line('M34 56 L45 59 M66 56 L55 59','#d7c58c',3.5)+
            p('M44 68 H56 L54 73 H46Z','#9ba69b',2.2));
        // 11. Broad kettle helm with a little sleepy face and a wooden liner.
        make('guard-kettle','Kettle Knight',
            p('M8 53 Q5 38 18 33 Q24 10 50 10 Q76 10 82 33 Q95 38 92 53 L84 68 Q50 79 16 68Z','#88949d')+
            p('M23 34 Q50 23 77 34 L80 45 Q50 55 20 45Z','#b6c0c3',3)+
            p('M12 51 Q50 62 88 51 L84 63 Q50 75 16 63Z','#657781',3)+
            p('M26 66 Q50 74 74 66 L70 81 Q50 89 30 81Z','#b49d7d',3)+
            line('M38 75 H44 M56 75 H62','#3f4544',3.5)+line('M31 22 Q39 15 48 15','#d7dddb',3));
        // 12. Friendly armadillo rolled into a layered protective cap.
        make('guard-rolled','Rollie',
            p('M17 29 Q27 9 50 9 Q77 9 88 36 L89 66 Q76 88 45 90 Q20 87 10 68 L9 51Z','#a58d71')+
            p('M22 26 Q43 12 70 22 L77 34 Q48 23 15 42Z','#c4ac87',3)+
            p('M13 43 Q51 22 84 39 L87 52 Q51 37 10 57Z','#c4ac87',3)+
            p('M11 59 Q46 39 87 56 L85 69 Q45 54 15 72Z','#b9a17f',3)+
            p('M32 63 Q47 49 67 61 L72 79 L47 88 L27 77Z','#e0c3a0',3.5)+
            p('M36 62 L30 47 L45 54 L47 64Z','#c6a785',3)+eye(45,69)+dot(31,76,3.6,'#3f3933'));
        // 13. Viking shield-maiden cap with a broad face guard and short wings.
        make('guard-norse','Shield Maiden',
            p('M24 28 L8 11 L13 39 L25 50 M76 28 L92 11 L87 39 L75 50','#e5d7b6')+
            p('M19 30 Q50 11 81 30 L88 62 L75 82 H25 L12 62Z','#7f94a5')+
            p('M15 46 Q50 36 85 46 L82 61 Q50 53 18 61Z','#b4c0c3',3.5)+
            p('M43 25 H57 L60 66 L50 76 L40 66Z','#afbdc1',3.4)+
            p('M19 64 Q50 73 81 64 L78 83 Q50 91 22 83Z','#536c7d',3.4)+
            dot(50,42,3.5,'#46565c')+dot(50,61,3.5,'#46565c'));
        // 14. A mischievous raccoon inside a thick padded hood.
        make('guard-raccoon','Raccoon Hood',
            p('M18 31 L13 9 L40 20 L50 13 L60 20 L87 9 L82 31 Q91 50 84 70 L72 84 H28 L16 70 Q9 50 18 31Z','#66747a')+
            p('M23 22 L30 29 L19 32Z','#b7b7ab',2.5)+p('M77 22 L70 29 L81 32Z','#b7b7ab',2.5)+
            p('M25 35 Q50 20 75 35 L79 56 Q68 75 50 79 Q32 75 21 56Z','#dddcd0',3.4)+
            p('M24 40 Q38 31 48 46 L40 58 Q25 60 24 40Z','#434b4c',3)+
            p('M76 40 Q62 31 52 46 L60 58 Q75 60 76 40Z','#434b4c',3)+
            dot(36,45,2.8,'#f4efd6')+dot(64,45,2.8,'#f4efd6')+
            p('M44 61 H56 L50 67Z','#303438',2.3)+p('M17 73 Q50 81 83 73 L80 85 Q50 94 20 85Z','#485c63',3.3));
        // 15. Thick ice block protecting a little face, no glow or gradients.
        make('guard-ice','Ice Buddy',
            p('M19 22 L39 9 L58 13 L80 8 L87 29 L94 49 L84 70 L79 88 L57 83 L37 91 L14 76 L18 56 L7 39Z','#d6e9e7')+
            p('M27 27 L39 17 L51 23 L72 18 L82 33 L83 56 L72 74 L49 80 L24 69 L20 44Z','#8bb7c8',3.3)+
            p('M31 40 Q50 26 69 40 L73 60 Q50 78 27 60Z','#a8d1d8',3)+
            eye(39,48)+eye(61,48)+p('M42 60 Q50 55 58 60 L55 65 H45Z','#536e80',2.6)+
            flat('M19 25 L37 13 L33 26 L20 40Z','#f1f5e8')+line('M74 23 L82 33','#f1f5e8',3.5));
        // 16. A squat armored robot with broad cheek pads and two bright eyes.
        make('guard-robot','Bunker Bot',
            p('M22 12 H78 L89 29 L89 70 L75 88 H25 L11 70 L11 29Z','#77878e')+
            p('M8 34 H23 L27 67 L16 78 L8 68Z','#a9b2b1',3.6)+p('M92 34 H77 L73 67 L84 78 L92 68Z','#a9b2b1',3.6)+
            p('M28 26 H72 L77 40 L71 64 H29 L23 40Z','#36494f',3.4)+
            p('M32 39 L44 36 L45 46 L34 49Z','#b5dfcd',2)+
            p('M68 39 L56 36 L55 46 L66 49Z','#b5dfcd',2)+
            p('M33 68 H67 L65 80 H35Z','#b8c2bd',3)+
            line('M41 73 H59','#617479',2.4));
        // 17. Bison helmet with thick curved horns and a broad woolly brow.
        make('guard-bison','Bison',
            p('M29 36 Q5 34 8 13 Q17 27 32 21Z','#e4cbaa')+
            p('M71 36 Q95 34 92 13 Q83 27 68 21Z','#e4cbaa')+
            p('M15 35 L22 24 L32 19 L42 14 L50 18 L58 14 L68 19 L78 24 L85 35 L88 62 L77 81 L50 90 L23 81 L12 62Z','#776052')+
            p('M21 39 L32 25 L46 28 L50 22 L54 28 L68 25 L79 39 L70 52 L30 52Z','#96785e',3.2)+
            p('M31 47 Q50 35 69 47 L76 65 Q69 80 50 80 Q31 80 24 65Z','#b89a7b',3.4)+
            eye(36,49)+eye(64,49)+e(50,66,14,9,'#806859',3)+
            dot(44,65,2.3,'#493f39')+dot(56,65,2.3,'#493f39'));
        // 18. An old-fashioned firefighter cap with a bright shield badge.
        make('guard-fire','Fire Rescue',
            p('M10 55 Q8 42 21 37 Q22 14 50 11 Q78 14 79 37 Q92 42 90 55 L86 73 Q50 89 14 73Z','#a65350')+
            p('M23 38 Q30 17 50 17 Q70 17 77 38 L70 47 H30Z','#c56a5a',3.4)+
            p('M39 23 L50 16 L61 23 L59 39 L50 46 L41 39Z','#d9b879',3)+
            p('M12 53 Q50 65 88 53 L85 66 Q50 81 15 66Z','#864644',3.5)+
            p('M26 70 Q50 79 74 70 L71 82 Q50 90 29 82Z','#d5ac84',3)+
            eye(39,75,3.4)+eye(61,75,3.4));
        // 19. A ladybug shell with round spots and a tiny smiling face.
        make('guard-ladybug','Ladybug Armor',
            p('M31 25 Q24 12 17 12 M69 25 Q76 12 83 12','none',3.7)+
            dot(17,12,4,'#394346')+dot(83,12,4,'#394346')+
            p('M22 34 Q50 7 78 34 L86 58 Q83 85 50 90 Q17 85 14 58Z','#bd655a')+
            p('M33 26 Q50 15 67 26 L71 39 Q50 52 29 39Z','#505b5b',3.5)+
            eye(40,31,3.8)+eye(60,31,3.8)+
            l('M50 46 V87',3.5)+
            dot(29,55,7,'#495153')+dot(71,55,7,'#495153')+
            dot(35,75,6,'#495153')+dot(65,75,6,'#495153')+
            line('M22 43 Q20 52 22 59','#d68a74',3.2));
        // 20. A soft woolly ram with curved, rounded horn guards.
        make('guard-ram','Ram Guard',
            p('M31 22 Q6 9 6 36 Q6 52 22 57 Q35 57 36 44 Q24 47 20 36 Q19 28 31 31Z','#c7ab82',3.8)+
            p('M69 22 Q94 9 94 36 Q94 52 78 57 Q65 57 64 44 Q76 47 80 36 Q81 28 69 31Z','#c7ab82',3.8)+
            p('M22 28 Q20 17 34 17 Q42 5 50 13 Q58 5 66 17 Q80 17 78 28 L85 59 Q82 79 66 86 H34 Q18 79 15 59Z','#d5d1b7')+
            p('M31 37 Q50 25 69 37 L75 61 Q68 78 50 81 Q32 78 25 61Z','#a99780',3.5)+
            eye(37,49)+eye(63,49)+p('M43 62 Q50 58 57 62 L50 68Z','#53483f',2.5)+
            l('M50 68 V72 M45 74 Q50 77 55 74',2)+
            line('M11 30 Q12 21 20 22 M89 30 Q88 21 80 22','#e5cfaa',2.5));
        // Five material-inspired extras, kept in the same game-native
        // flat sprite language, rather than photorealistic illustrations.
        make('native-steel-real','Steel',
            p('M17 28 Q27 10 50 10 Q73 10 83 28 L88 57 L80 76 L63 85 L57 70 H43 L37 85 L20 76 L12 57Z','#969fa6')+
            flat('M21 34 Q30 16 50 16 Q66 16 77 30 L64 37 H33Z','#c0c6c7')+
            p('M15 52 Q50 40 85 52 L82 65 Q50 54 18 65Z','#78858d',3)+l('M50 13 V43',3),true);
        make('native-bronze-real','Bronze',
            p('M15 40 Q18 11 50 10 Q82 11 85 40 L88 65 L75 83 L25 83 L12 65Z','#ab8759')+
            flat('M22 34 Q29 17 50 15 Q70 15 77 32 L65 39 H35Z','#c5a16d')+
            p('M13 58 Q50 72 87 58 L82 72 Q50 88 18 72Z','#8d704e',3)+l('M39 17 Q30 33 31 58 M61 17 Q70 33 69 58',3),true);
        make('native-obsidian-real','Obsidian',
            p('M50 9 L75 20 L88 45 L84 69 L65 86 L35 86 L16 69 L12 45 L25 20Z','#515563')+
            flat('M28 24 L50 15 L69 23 L59 44 L31 45Z','#737887')+
            flat('M21 53 L32 48 L42 68 L35 79 L23 67Z','#656a77')+
            p('M50 45 L65 53 L62 71 L50 81 L38 71 L35 53Z','#404651',3),true);
        make('native-ceramic-real','Ceramic',
            p('M50 9 L76 22 L88 48 L82 72 L65 87 L35 87 L18 72 L12 48 L24 22Z','#a3aaa7')+
            p('M50 15 L72 27 L78 44 L50 54 L22 44 L28 27Z','#d9dcd0',3)+
            p('M17 50 L46 59 L43 80 L26 75Z','#c1c8c0',3)+
            p('M83 50 L54 59 L57 80 L74 75Z','#c1c8c0',3),true);
        make('native-hide-real','Thick Hide',
            p('M18 32 Q30 11 50 11 Q70 11 82 32 L85 61 L73 82 L60 75 H40 L27 82 L15 61Z','#8d7057')+
            flat('M24 33 Q33 17 50 16 Q66 16 76 31 Q50 24 24 33Z','#b0916f')+
            p('M17 55 Q50 43 83 55 L80 68 Q50 55 20 68Z','#aa8b69',3)+
            l('M50 15 V45',3),true);
        return a;
    }

    // Redraw only the unapproved concepts; approved art keeps its exact
    // original bytes and saved cosmetic IDs. Independent compositions
    // share only the primitive serializers and the native facing angle.
    function nxRefreshHatArtwork(collection,original){
        const ink='#303639';
        const p=(d,f,w=3.7)=>'<path d="'+d+'" fill="'+f+'" stroke="'+ink+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
        const flat=(d,f)=>'<path d="'+d+'" fill="'+f+'"/>';
        const e=(x,y,rx,ry,f,w=3.3)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+ink+'" stroke-width="'+w+'"/>';
        const c=(x,y,r,f,w=3.3)=>e(x,y,r,r,f,w);
        const line=(d,col=ink,w=2.7)=>'<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
        const dot=(x,y,r,f)=>c(x,y,r,f,0);
        const eye=(x,y,r=4.8)=>dot(x,y,r,'#293337')+dot(x-1.3,y-1.5,1.35,'#f8f2dc');
        const g=(v,t)=>'<g transform="'+t+'">'+v+'</g>';
        const rim=(f='#967451')=>p('M16 73 Q50 84 84 73 L82 84 Q50 94 18 84Z',f,3.3)+line('M25 81 Q50 87 75 81',ink,2.1);
        const petals=(n,body)=>Array.from({length:n},(_,i)=>g(body,'rotate('+(i*360/n)+' 50 49)')).join('');
        const replacement=new Map();
        const make=(key,body)=>{
            const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 200 200"><g transform="rotate(-90 100 100) scale(2)" stroke-linejoin="round" stroke-linecap="round">'+body+'</g></svg>';
            replacement.set(collection+'-'+key,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));
        };
        if(collection==='bush'){
            // 1. A floppy mushroom cap with a sleepy cream-colored face.
            make('toadstool',
                p('M11 45 Q8 25 29 15 Q45 2 65 12 Q90 19 90 43 L78 54 Q50 63 22 54Z','#bc5d55')+
                e(28,27,9,7,'#ede0ba',2.4)+e(61,20,11,7,'#ede0ba',2.4)+e(77,39,7,5,'#ede0ba',2.4)+
                p('M26 50 Q50 61 74 50 L76 76 Q50 92 24 76Z','#d4b895')+eye(38,66)+eye(62,66)+line('M45 75 Q50 78 55 75')+
                p('M19 48 Q50 59 81 48 L78 56 Q50 68 22 56Z','#8e5148',3));
            // 2. Cactus creature, irregular arms and a tiny flower.
            make('cactus',
                p('M23 51 Q7 53 7 36 L7 23 Q7 16 15 16 Q22 17 22 25 V36 H30 M77 53 Q93 53 93 37 V28 Q93 20 85 20 Q78 20 78 28 V38 H70','#759a68')+
                p('M26 35 Q26 12 50 12 Q74 12 74 35 L80 72 Q50 87 20 72Z','#8eb07b')+
                line('M37 18 Q32 35 33 63 M63 18 Q68 35 67 63','#587d56',2.8)+
                eye(38,47)+eye(62,47)+line('M45 57 Q50 60 55 57')+
                p('M46 15 Q31 4 41 2 Q50 0 52 9 Q58 0 66 8 Q71 17 54 19Z','#cc7a86',2.8)+dot(51,11,4,'#e0c274')+rim('#a87c55'));
            // 3. Sunny blossom with a recognizable little face.
            make('sunflower',
                petals(10,p('M40 23 Q31 9 50 5 Q69 9 60 23 L50 31Z','#d9b75e',3))+
                c(50,49,32,'#96734b')+c(50,49,25,'#b38b58',2.8)+
                eye(39,44,5.3)+eye(61,44,5.3)+line('M43 57 Q50 63 57 57','#594537',3)+
                p('M25 73 Q12 59 10 70 Q14 88 34 85 M75 73 Q88 59 90 70 Q86 88 66 85','#718d62',3.3)+rim('#89694c'));
            // 4. Reed frog with broad lily-pad body and round cheeks.
            make('frog',
                e(28,24,16,16,'#7f9d65')+e(72,24,16,16,'#7f9d65')+
                p('M14 43 Q19 21 50 21 Q81 21 86 43 L87 69 Q50 87 13 69Z','#87a56d')+
                e(28,27,10,9,'#e4d8a1',3)+e(72,27,10,9,'#e4d8a1',3)+eye(28,28,5.5)+eye(72,28,5.5)+
                p('M19 52 Q50 39 81 52 L80 65 Q50 79 20 65Z','#c6ce91',3)+line('M35 55 Q50 62 65 55','#53684b',2.8)+dot(24,56,4.2,'#d7a47d')+dot(76,56,4.2,'#d7a47d')+rim('#708b59'));
            // 5. Hedgehog tucked inside a short fan of leaves.
            make('hedgehog',
                p('M9 49 L18 37 L11 25 L28 25 L28 11 L43 20 L50 6 L57 20 L72 11 L72 25 L89 25 L82 37 L91 49 L83 72 L69 87 H31 L17 72Z','#88705b')+
                p('M25 41 Q50 23 75 41 L79 60 Q68 81 50 85 Q32 81 21 60Z','#d7b892')+
                p('M21 27 L33 37 L22 43 M79 27 L67 37 L78 43','#a98b6a',2.8)+eye(37,48)+eye(63,48)+p('M43 64 Q50 59 57 64 L50 70Z','#514037',2.5)+line('M50 70 V74')+rim('#79604d'));
            // 6. Emerald beetle, chunky wings and visible feelers.
            make('beetle',
                line('M36 21 Q25 6 15 14 M64 21 Q75 6 85 14',ink,4)+dot(15,14,4,'#566c53')+dot(85,14,4,'#566c53')+
                p('M20 32 L9 26 L10 43 L20 50 M80 32 L91 26 L90 43 L80 50 M21 63 L8 67 L16 83 L31 77 M79 63 L92 67 L84 83 L69 77','#67836b',3.3)+
                p('M50 12 Q79 13 84 43 L85 64 Q73 88 50 90 Q27 88 15 64 L16 43 Q21 13 50 12Z','#6d9678')+
                p('M50 34 Q26 28 21 54 Q23 76 50 86Z','#91b28a',3)+p('M50 34 Q74 28 79 54 Q77 76 50 86Z','#769b75',3)+
                p('M29 24 Q50 12 71 24 L74 38 Q50 48 26 38Z','#416758',3)+eye(38,31,4)+eye(62,31,4));
            // 7. A lotus blossom with five broad petals, not a jeweled helmet.
            make('lotus',
                p('M50 82 Q13 90 7 55 Q22 51 35 62 Q13 31 16 21 Q38 22 44 42 Q37 18 50 7 Q63 18 56 42 Q62 22 84 21 Q87 31 65 62 Q78 51 93 55 Q87 90 50 82Z','#d18fa6')+
                p('M50 78 Q23 66 29 35 Q43 39 50 54 Q57 39 71 35 Q77 66 50 78Z','#e7b4bd',3.3)+
                p('M50 82 Q31 77 40 56 L50 45 L60 56 Q69 77 50 82Z','#c97794',3)+
                p('M13 68 Q29 83 50 80 Q71 83 87 68 L78 85 Q50 95 22 85Z','#73966c',3.5)+line('M31 53 L44 67 M69 53 L56 67','#b9688a',2.5));
            // 8. Acorn pixie with a textured cap in only four broad bands.
            make('acorn',
                p('M15 38 Q15 18 36 14 L46 10 L48 4 L57 6 L58 12 Q83 16 85 38 L80 49 H20Z','#8f7759')+
                p('M19 43 Q50 28 81 43 L76 67 Q68 86 50 89 Q32 86 24 67Z','#c79b6a')+
                line('M26 24 Q50 17 74 24 M20 34 Q50 25 80 34','#635646',3)+line('M38 17 L35 35 M62 17 L65 35','#635646',2.8)+
                eye(37,54)+eye(63,54)+line('M44 67 Q50 72 56 67','#6e523f',2.8)+rim('#987551'));
            // 9. A little honey bee sheltering behind its own wax cap.
            make('honey',
                p('M30 33 Q6 27 9 13 Q24 6 39 22 M70 33 Q94 27 91 13 Q76 6 61 22','#dedccd',3.2)+
                line('M39 21 Q35 5 27 8 M61 21 Q65 5 73 8',ink,3.6)+
                p('M50 14 Q83 14 87 45 L84 72 Q50 91 16 72 L13 45 Q17 14 50 14Z','#d8b15c')+
                p('M16 42 Q50 35 84 42 L86 53 Q50 47 14 53Z','#665647',3)+
                p('M17 64 Q50 57 83 64 L79 77 Q50 86 21 77Z','#665647',3)+
                e(50,31,20,13,'#e2c47f',3)+eye(42,31,4)+eye(58,31,4)+
                line('M46 39 Q50 41 54 39','#6a5540',2.3));
            // 10. Bonsai pot with three cloudlike foliage clusters.
            make('bonsai',
                p('M44 66 Q52 46 43 29 L52 23 Q62 43 58 66Z','#94714e',3.5)+
                p('M44 45 L24 33 L28 25 L50 37 M55 42 L76 30 L81 38 L60 51','#94714e',3)+
                p('M8 32 Q4 19 19 16 Q23 4 39 12 Q49 9 54 22 L49 35 Q29 45 8 32Z','#789d6c')+
                p('M46 21 Q45 9 58 6 Q72 2 80 14 Q95 12 94 29 Q90 40 71 40 Q52 39 46 21Z','#90b17a')+
                p('M27 58 H73 L80 70 L72 85 H28 L20 70Z','#ba8064')+
                p('M20 59 Q50 66 80 59 L80 69 Q50 76 20 69Z','#d4a080',3)+eye(39,77,3.6)+eye(61,77,3.6));
            // 11. Bamboo panda: a rounded face framed with tall leaves.
            make('bamboo',
                p('M14 69 L13 12 L23 10 L27 71 M86 69 L87 12 L77 10 L73 71','#8ca66d',3.5)+
                p('M22 30 Q5 24 7 9 Q26 12 28 27 M78 30 Q95 24 93 9 Q74 12 72 27','#668f61',3)+
                e(25,27,12,12,'#41494a')+e(75,27,12,12,'#41494a')+
                p('M14 49 Q15 22 50 21 Q85 22 86 49 L80 73 Q50 88 20 73Z','#dedcc9')+
                e(34,46,10,12,'#49504e',2.8)+e(66,46,10,12,'#49504e',2.8)+eye(34,46,3.8)+eye(66,46,3.8)+
                p('M43 59 H57 L50 66Z','#394040',2.3)+rim('#71895d'));
            // 12. Tiny forest golem with a leafy fringe.
            make('golem',
                p('M14 29 L31 15 L69 15 L86 29 L89 66 L76 83 H24 L11 66Z','#90978c')+
                p('M17 27 Q20 9 37 15 Q45 5 56 15 Q73 8 82 24 L76 36 L60 31 L48 38 L32 30 L22 37Z','#769660')+
                p('M23 42 L42 39 L45 52 L26 57Z','#464f48',3)+p('M77 42 L58 39 L55 52 L74 57Z','#464f48',3)+
                flat('M29 44 L39 43 L39 49 L30 51Z','#d6d99b')+flat('M71 44 L61 43 L61 49 L70 51Z','#d6d99b')+
                p('M34 66 L50 58 L66 66 L64 75 H36Z','#b9beb0',3)+line('M43 69 H57')+rim('#737e6c'));
            // 13. Venus flytrap as a friendly face peeking through its jaws.
            make('flytrap',
                p('M14 44 Q3 17 30 9 Q51 6 50 35 Q49 6 70 9 Q97 17 86 44 L69 53 H31Z','#8ba66e')+
                p('M21 25 Q39 14 44 35 L37 44 L24 39Z','#bc7b82',3)+p('M79 25 Q61 14 56 35 L63 44 L76 39Z','#bc7b82',3)+
                p('M22 34 L27 43 L31 36 M37 34 L40 43 L44 35 M78 34 L73 43 L69 36 M63 34 L60 43 L56 35','#e3d6af',2.3)+
                p('M20 55 Q50 38 80 55 L83 74 Q50 91 17 74Z','#69905e')+
                e(50,60,21,13,'#b4c58a',3)+eye(40,59)+eye(60,59)+rim('#947750'));
            // 14. Monarch butterfly, four big wings and a small friendly body.
            make('butterfly',
                p('M43 45 Q18 6 7 16 Q1 36 28 52 Q4 55 13 76 Q30 86 44 63Z','#c98e58')+
                p('M57 45 Q82 6 93 16 Q99 36 72 52 Q96 55 87 76 Q70 86 56 63Z','#c98e58')+
                p('M14 24 L28 30 L40 48 L23 42Z','#e4bc81',3)+p('M86 24 L72 30 L60 48 L77 42Z','#e4bc81',3)+
                p('M16 63 L36 57 L30 73Z','#e8c68e',3)+p('M84 63 L64 57 L70 73Z','#e8c68e',3)+
                e(50,55,12,25,'#655749')+e(50,34,11,11,'#81705b',3)+eye(46,34,3)+eye(54,34,3)+
                line('M45 25 L38 12 M55 25 L62 12',ink,3.2));
            // 15. Snail curling into a garden cap, head tilted to the side.
            make('snail',
                p('M14 69 Q11 47 29 43 L45 51 L81 51 Q91 55 91 69 L85 81 Q50 95 14 81Z','#9eb47d')+
                c(58,42,31,'#b89a73')+c(58,42,23,'#d2b88e',3)+
                p('M59 23 Q80 24 78 45 Q75 63 58 61 Q42 60 42 46 Q42 34 55 33 Q67 33 67 44 Q65 51 59 48','none',3.1)+
                line('M20 52 L15 35 M32 48 L33 31',ink,3.2)+c(15,34,6,'#a8bd87',2.8)+c(33,30,6,'#a8bd87',2.8)+eye(15,34,2.8)+eye(33,30,2.8)+line('M21 63 Q26 67 31 63','#536747',2.6));
            // 16. Daisies woven around an open green crown.
            make('daisies',
                p('M16 43 Q19 13 50 13 Q81 13 84 43 L85 72 Q50 87 15 72Z','#799a65')+
                p('M20 44 Q50 21 80 44 L78 60 Q50 71 22 60Z','#a0b581',3)+
                [[24,35],[50,19],[76,35]].map(([x,y])=>g(p('M0 -12 Q8 -16 8 -6 Q18 -6 12 2 Q15 10 5 9 Q0 18 -5 9 Q-15 10 -12 2 Q-18 -6 -8 -6 Q-8 -16 0 -12Z','#eae5cb',2.5)+c(0,0,5,'#d4b55f',2),'translate('+x+' '+y+')')).join('')+
                eye(38,55)+eye(62,55)+line('M45 63 Q50 66 55 63')+rim('#8b7250'));
            // Five material-inspired variants retain the same labels and IDs.
            make('fern-real',
                p('M18 72 Q9 46 21 24 Q25 44 41 45 Q33 14 50 7 Q67 14 59 45 Q75 44 79 24 Q91 46 82 72Z','#6f925d')+
                [0,1,2].map(i=>p('M50 '+(21+i*16)+' Q34 '+(12+i*16)+' 29 '+(23+i*16)+' Q38 '+(31+i*16)+' 50 '+(32+i*16)+' Q62 '+(31+i*16)+' 71 '+(23+i*16)+' Q66 '+(12+i*16)+' 50 '+(21+i*16)+'Z','#91b37a',2.4)).join('')+
                line('M50 12 V72','#4c7049',3)+rim('#a08357'));
            make('straw-real',
                p('M9 56 Q4 44 16 36 Q20 11 50 10 Q80 11 84 36 Q96 44 91 56 L85 72 Q50 87 15 72Z','#bc9e67')+
                p('M22 37 Q50 24 78 37 L80 48 Q50 59 20 48Z','#98794e',3)+
                line('M28 18 Q50 11 72 18 M23 29 Q50 20 77 29 M16 57 Q50 74 84 57','#91754c',2.6)+line('M37 14 L34 34 M63 14 L66 34','#e2c88d',2.5));
            make('moss-real',
                p('M17 30 L33 12 L66 12 L83 27 L90 55 L80 79 L50 90 L20 79 L10 55Z','#91968a')+
                p('M16 29 Q18 12 36 16 Q46 6 58 14 Q76 6 84 29 L75 40 L61 34 L47 43 L31 34 L21 43Z','#74975f')+
                line('M24 49 L38 46 L45 63 M68 47 L59 64 L70 75','#69766a',3)+flat('M21 53 L31 48 L35 56 L24 63Z','#b4b8a5')+rim('#777e6b'));
            make('pinecone-real',
                p('M50 8 Q69 15 80 36 L86 63 Q75 85 50 91 Q25 85 14 63 L20 36 Q31 15 50 8Z','#947355')+
                [ [50,23],[32,36],[68,36],[50,49],[29,60],[71,60],[50,73] ].map(([x,y])=>g(p('M-13 -6 Q0 -15 13 -6 L10 5 L0 13 L-10 5Z','#b69a72',2.6)+line('M-6 -4 L0 5 L6 -4','#806348',2),'translate('+x+' '+y+')')).join(''));
            make('boonie-real',
                p('M7 56 Q3 40 19 36 Q25 11 50 10 Q75 11 81 36 Q97 40 93 56 L87 71 Q50 89 13 71Z','#858e66')+
                p('M22 36 Q50 25 78 36 L80 48 Q50 59 20 48Z','#5d7054',3.2)+
                flat('M27 27 L38 17 L47 22 L44 35 L27 36Z','#a7aa78')+flat('M54 15 L68 19 L74 32 L61 35Z','#657b59')+
                line('M13 58 Q50 73 87 58','#657554',3)+line('M20 65 Q50 78 80 65','#a2a57a',2.2));
        }else if(collection==='spike'){
            // A rounded thorned cap with a broad face instead of a generic disc.
            make('saw',
                p('M50 7 L58 17 L72 10 L74 24 L88 24 L83 38 L94 47 L84 57 L91 70 L77 73 L74 87 L59 80 L50 93 L41 80 L26 87 L23 73 L9 70 L16 57 L6 47 L17 38 L12 24 L26 24 L28 10 L42 17Z','#98a9af')+
                e(50,49,30,29,'#536a76')+p('M27 38 Q50 24 73 38 L72 58 Q50 69 28 58Z','#708b95',3)+
                line('M34 44 L44 48 M66 44 L56 48','#e2d5a5',3.7)+p('M43 58 H57 L54 64 H46Z','#3c535e',2.7));
            make('frost',
                p('M13 51 L8 29 L28 38 L29 13 L43 24 L50 5 L57 24 L71 13 L72 38 L92 29 L87 51 L80 79 Q50 94 20 79Z','#9cc7d3')+
                p('M26 41 L50 19 L74 41 L69 70 Q50 84 31 70Z','#c1dfe0',3)+
                flat('M50 19 L50 74 L31 70 L26 41Z','#dfeddf')+
                p('M32 46 L44 43 L43 53 L34 55Z','#50778d',2.6)+p('M68 46 L56 43 L57 53 L66 55Z','#50778d',2.6)+rim('#6a8c9f'));
            make('urchin',
                p('M50 5 L59 19 L72 9 L74 26 L88 21 L84 38 L96 46 L85 57 L94 70 L78 73 L78 89 L63 82 L50 95 L37 82 L22 89 L22 73 L6 70 L15 57 L4 46 L16 38 L12 21 L26 26 L28 9 L41 19Z','#87769c')+
                c(50,50,31,'#a18bb0')+e(50,51,22,18,'#c6aec4',3)+
                eye(41,49,5.5)+eye(59,49,5.5)+p('M43 62 Q50 57 57 62 L50 67Z','#665372',2.6)+
                [ [33,28],[66,28],[26,68],[74,68] ].map(([x,y])=>dot(x,y,3,'#d6b7cd')).join(''));
            make('scorpion',
                p('M62 30 Q86 23 81 12 L75 9 L82 3 L93 10 Q99 33 77 43Z','#b88b69')+
                p('M18 44 Q4 39 5 23 L17 15 L26 25 L17 33 L31 37 L32 50Z','#d09b75')+
                p('M82 44 Q96 39 95 23 L83 15 L74 25 L83 33 L69 37 L68 50Z','#d09b75')+
                p('M16 46 L8 57 L21 64 L11 75 L27 80 M84 46 L92 57 L79 64 L89 75 L73 80','#a77359',3.3)+
                p('M25 35 Q50 19 75 35 L81 68 Q50 92 19 68Z','#b98361')+
                p('M29 42 Q50 31 71 42 L71 52 Q50 62 29 52Z','#d6a77c',3)+
                eye(38,43,4.5)+eye(62,43,4.5)+line('M29 64 Q50 76 71 64','#805c49',3)+line('M34 76 Q50 83 66 76','#805c49',2.6));
            make('rhino-beetle',
                p('M35 29 Q35 14 46 10 L50 3 L57 12 L53 20 L65 29Z','#66847b')+
                p('M21 35 L8 27 L8 43 L19 49 M79 35 L92 27 L92 43 L81 49 M19 62 L8 68 L15 82 L28 77 M81 62 L92 68 L85 82 L72 77','#647d75',3.3)+
                p('M50 19 Q80 19 86 48 L83 70 Q50 94 17 70 L14 48 Q20 19 50 19Z','#548776')+
                p('M50 40 Q27 33 21 56 Q23 76 50 87Z','#82a896',3)+p('M50 40 Q73 33 79 56 Q77 76 50 87Z','#699180',3)+
                p('M29 27 Q50 17 71 27 L73 40 Q50 49 27 40Z','#41675d',3)+eye(39,32,4.5)+eye(61,32,4.5));
            make('lantern',
                p('M39 19 V8 Q50 0 61 8 V19Z','#79718e')+
                p('M14 30 L26 16 L50 23 L74 16 L86 30 L78 40 H22Z','#756b89')+
                p('M23 38 H77 L84 69 L72 88 H28 L16 69Z','#53665e')+
                p('M32 44 H68 L73 68 L63 79 H37 L27 68Z','#94b992',3)+
                p('M50 72 Q34 60 46 49 Q45 60 51 56 Q58 51 55 45 Q70 62 60 72Z','#e0e0a0',2.7)+
                line('M32 40 L38 81 M68 40 L62 81',ink,3.4)+p('M18 73 L30 83 H70 L82 73 L76 91 H24Z','#766d89',3));
            make('thorn-vine',
                p('M11 47 L6 24 L25 31 L28 11 L43 23 L51 7 L61 23 L77 11 L77 33 L94 25 L89 51 L82 77 Q50 93 18 77Z','#7f9b6f')+
                p('M20 49 Q50 27 80 49 L77 67 Q50 80 23 67Z','#a5b77d',3)+
                p('M14 41 L4 38 L10 58 M87 42 L96 38 L90 58 M35 18 L28 5 L23 18 M65 18 L72 5 L77 18','#d0ca99',2.9)+
                eye(38,49)+eye(62,49)+line('M44 60 Q50 64 56 60')+rim('#68825e'));
            make('mech-spider',
                p('M28 34 L14 15 L5 26 L19 47 M72 34 L86 15 L95 26 L81 47 M24 47 L6 48 L7 64 L23 61 M76 47 L94 48 L93 64 L77 61 M29 63 L15 83 L27 90 L40 72 M71 63 L85 83 L73 90 L60 72','#82949f')+
                p('M50 17 L76 29 L84 53 L73 77 L50 87 L27 77 L16 53 L24 29Z','#647b8a')+
                p('M29 38 H71 L76 53 L65 65 H35 L24 53Z','#354951',3.4)+
                e(40,51,7,5,'#d7a86b',2.4)+e(60,51,7,5,'#d7a86b',2.4)+dot(38,50,2,'#f0dfb5')+dot(58,50,2,'#f0dfb5')+
                p('M39 70 H61 L58 79 H42Z','#a6b0b3',3));
            make('angler',
                p('M23 37 L6 23 L8 56 L20 65 M76 37 L94 22 L88 59 L79 67','#6c939a')+
                p('M50 26 Q75 22 87 47 L83 73 Q50 96 17 73 L13 47 Q25 22 50 26Z','#6b939c')+
                p('M23 51 Q50 39 77 51 L76 72 Q50 88 24 72Z','#384d57',3)+
                p('M29 53 L34 64 L40 49 M60 49 L66 64 L71 53 M42 76 L47 65 L52 77 M56 76 L61 66 L66 73','#dddcca',2.3)+
                e(32,40,9,9,'#d5deb2',3)+e(68,40,9,9,'#d5deb2',3)+eye(32,41,4.7)+eye(68,41,4.7)+
                line('M50 26 Q42 7 60 8 Q71 8 72 18','#486873',4)+c(72,18,8,'#b6d6a7',3)+dot(70,16,2.7,'#f4eed0'));
            make('comet',
                p('M15 62 L7 33 L32 39 L23 9 L48 26 L65 6 L71 29 L92 18 L83 46 Q96 75 67 89 Q38 99 15 62Z','#c57358')+
                p('M22 58 L17 44 L38 48 L34 26 L51 40 L64 23 L68 44 L83 34 L75 54 Q84 77 60 84 Q35 87 22 58Z','#dfa36a',3)+
                p('M30 46 L49 34 L71 43 L81 64 L64 85 L38 84 L19 66Z','#746b7d')+
                flat('M30 46 L49 34 L53 56 L19 66Z','#a091a1')+p('M30 58 L43 54 L44 64 L32 66Z','#3e414d',2.5)+p('M70 58 L57 54 L56 64 L68 66Z','#3e414d',2.5)+
                line('M41 76 H59','#e2b275',3));
            make('turtle',
                p('M37 23 L50 6 L63 23 M22 36 L7 24 L7 46 L20 52 M78 36 L93 24 L93 46 L80 52 M22 68 L9 82 L29 87 M78 68 L91 82 L71 87','#c1c58c',3.3)+
                p('M50 17 Q79 17 85 44 L86 69 Q71 90 50 90 Q29 90 14 69 L15 44 Q21 17 50 17Z','#698761')+
                p('M50 30 L70 43 L67 63 L50 77 L33 63 L30 43Z','#9eb17a',3)+p('M50 29 L60 46 L50 60 L40 46Z','#d2d49b',3)+
                line('M30 43 L16 37 M70 43 L84 37 M33 63 L18 75 M67 63 L82 75 M50 77 V89',ink,2.7));
            make('cathedral',
                p('M13 76 V36 L26 13 L38 32 L50 5 L62 32 L74 13 L87 36 V76 Q50 93 13 76Z','#747c8e')+
                p('M50 17 L65 40 L50 55 L35 40Z','#b9d1da',3)+p('M26 24 L35 45 L26 64 L17 45Z','#c9909d',3)+p('M74 24 L65 45 L74 64 L83 45Z','#9cbeb0',3)+
                p('M34 58 L50 45 L66 58 L60 77 H40Z','#d9b781',3)+
                line('M40 61 L46 65 M60 61 L54 65','#5b6273',3)+rim('#565e71'));
            make('coil',
                p('M14 43 L7 25 L26 27 L25 11 L42 21 L50 5 L58 21 L75 11 L74 27 L93 25 L86 43 L89 67 L74 85 H26 L11 67Z','#83a9bb')+
                c(50,49,31,'#626f86')+c(50,49,23,'#a9c5cb',3)+
                p('M53 29 L35 51 H48 L44 70 L65 44 H52Z','#e3d38e',3)+
                [ [21,40],[79,40],[26,70],[74,70] ].map(([x,y])=>c(x,y,4.5,'#c6a579',2.2)).join('')+rim('#536875'));
            // Preserve the approved dragon skull, rose, volcano, kabuto,
            // oni, knight, crab and bone study exactly as delivered.
            make('steel-real',
                p('M16 29 L10 9 L32 20 L50 6 L68 20 L90 9 L84 29 L88 56 L79 79 Q50 94 21 79 L12 56Z','#8d9ba4')+
                p('M21 34 Q50 18 79 34 L78 44 Q50 34 22 44Z','#bac4c6',3)+
                p('M18 53 Q50 44 82 53 L79 64 Q50 55 21 64Z','#697e8b',3)+
                line('M50 10 V45',ink,3)+[25,50,75].map(x=>c(x,57,3.4,'#cdd4ce',2)).join('')+rim('#536771'));
            make('obsidian-real',
                p('M11 49 L9 24 L30 32 L37 9 L51 27 L68 6 L77 32 L93 25 L88 60 L76 83 L50 90 L24 83Z','#555b6a')+
                p('M37 9 L51 27 L50 55 L30 32Z','#787f8a',3)+p('M68 6 L77 32 L70 59 L50 55Z','#646f7e',3)+
                p('M23 49 L50 55 L77 49 L73 75 L50 86 L27 75Z','#434b57',3)+
                line('M32 55 L43 59 M68 55 L57 59','#a9b9be',3.5));
            make('shell-real',
                p('M50 6 L60 20 L78 12 L78 28 L93 37 L85 49 L93 65 L75 72 L74 90 L54 81 L38 92 L27 77 L8 74 L17 56 L7 43 L23 31 L24 13 L41 20Z','#c2a184')+
                p('M29 34 Q50 19 70 35 Q88 50 70 69 Q57 83 39 70 Q25 59 39 45 Q51 36 61 48 Q66 59 55 62 Q48 62 47 54','none',4)+
                line('M28 28 L23 42 M77 30 L83 44 M29 77 L39 83','#e5cbaa',3.1)+
                flat('M50 9 L58 23 L48 29 L39 20Z','#e2c7a6'));
            make('leather-real',
                p('M17 33 L11 13 L32 23 L50 7 L68 23 L89 13 L83 33 L86 64 L75 84 H25 L14 64Z','#876e5d')+
                p('M23 34 Q50 17 77 34 L76 46 Q50 33 24 46Z','#aa8c70',3)+
                p('M15 55 Q50 45 85 55 L82 69 Q50 59 18 69Z','#605046',3.4)+
                [26,42,58,74].map((x,i)=>c(x,57+(i===1||i===2?3:0),3.7,'#c9b48d',2)).join('')+rim('#70594a'));
        }
        return original.map(skin=>skin.id==='spike-rhino-beetle'&&collection==='spike'?{...skin,label:'Happy Face',authorSource:'players',src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAMAAABrrFhUAAAAYFBMVEUAAAAtLy33z0eCMjL8/PzolZX3zjxeMyxgVCatmE3MsFUsLy4sLy5iYV6JdDVeXl6fjTiXZ1Olo6IAXl4FZgXGqDzHdXUwL0E8QCp2AHZcCQkA/wB4OkJ+gYAAAP8/QUACqJMXAAAAIHRSTlMA/v///////////2Cf//8C////AgP/////AgMB//8B/0xKKV4AAA1ZSURBVHja7V3pYts4DpbUmpeoyznbmd19/7dc27Ik3gRlWVBk4UcnmSZN8BEAQZxZdtBBBx100EEHHXTQQQcddNBBBx100EHbp+bv67F8+7OUMu9JyrJ8Me7LgfeJ5Otg4OD+Ti+BQZmHSO5d+sPs7x8CmQOoHMzki0n//oVA5mDapQwk8L/L+yBPo/LF+d8dAk75Z4x1XVdf/rN7BGz+ac1FMRLv2K4tocU/a3vGyZX6D1vmQGAX9K7f/195/s2vvPcAFAMSRSHYXv0B8/gLm3pJ4NQ0A80OFaAt/GQKwT4eQDpPfJJ7F7H9KYE0+A8BQEwE9vYComH+bRmQ2duuBKAezH/IDtB9iYBu/2PHf/OKdmQFGl0DRAEiticRMBUAQmJPTwKVlwJKTNOBZi8msAYDIH6eDjTNu9MEyHQLYIrAln08z+uncWoAg/OvXQTlhpn/5+7r3MnxFbM0QAdAbk7YBxdvym5qF7ea6Sx1J3iWDmzRE3CzbsBgApBgAshGAWhgzCsJX+VLKRyAi7tYb88K+tLaUEqwgRcA2i1eAw9w/8MBeLOetc8FoNieBDx2+MNLsChAr8HtAbAA+30sJB4M2CIAZb4QMf4TfeHF2L9BIH6cIyTzZakWPwqAyPEzxuqWcy7u1LZtzRiNm4KoKRSbeAwFbB+lrL7w7XnJtG0IhYsekBgC9QYAaMqANRt5v3Jy54b0H/efCF57QbjFxjduA9+82v/NhrS27xTH/y+4D4OwMST6a/h9S9rfc0/ImM50pjkVXW6Z+x/i0Lcgkg10Hj+tRZFOwg1B51QDYgkAToZYLsZ+b9KoTw3cQoSeF/DILJnHPrlZgwRDwJHTAi71rwq4Ix+/2MKGgCOnh8tHPNhEW8BNTC8qoedG10+LlJ5n3ALEqRsBoqqLQK4PsPmvH5R91cB31r/eBnPj618BpesJS4rFyDaGPCgk6OfPBq9nEfaJVQGjIEAK+y9LbP7H419ICG6lcA47QG4/wLIR6/LfOPl/All8tj6nGfn8F7n8XMZQN/RfF6C589m0dtrjgTD2Ms8DZAMgbfP3PAgYhP83TP6rBU1fvBzSyX+DaQDq4tnEYl1TqAaAFQUqAusHQdbU/7gWrN85Ka37j+DJAEIMTDcAdLn7nwTj32IzvVL6byCC/OgcTZ8ST1gUXA6Ixn5jF/RHDlSItr5Q28fHiTNILoTg7YU+guLUbmOGAvgCvHU21YrgUtZ+DLHcEQDBtfQYZR0XsEDZFvKfLPU9PyS9h4yQOyvGPCFlgd4dYfS0BTuafD48G7vghD8nSHugiJJLs81AidEfAvcAa+/FLRwprUAmQLUXyEpgBAEY+BHrChzEAHC/sBlyGgjqAYhQ2l8AAchpG7kLcX2gGhbG+a7O5/Pv87mqAgDQkRzVAX7NWj0XrB0P8Px/T1Q5Abhz/q8TA6M64PIhRQwDlcE8jUdRz1EAfulkYFAbCGDmAoEugG6qq1QALhD8qyOgeMsELxv8BhUA07Y5ACBhAAwh0N7bhghcfRMUJzAQBDAvwHMyAKYpGDsoiaNLDEMDvkKPIOvRFgXAIQKGFNR+EUPRgK+QBbA8oN/zALhBoJTIeH5EiWMCORyA6hEAqPPV0SKIwB/NBAbSQNwvAHMAoIr3NF4Gmp+xmgbIOXeg5gakAnChrKNG5hlPB4B93czPP/wanAA4najDIUJpFATGQXoA/vf74vtXlcb+DAA+T6dT50J9/eLYvyXsGSQsy/cAAN3ppCDAcMujgX3NCwJAe/5Pp0q/CQiODgA14GNBCbjzfzpPAYixAGdlHdAfgnUcgP+kAED9BuCkKUE1mcHVdUCCvCAyAJA9DMCoAIoSfAvni2htAAJeEJmlAnEATmoVIjF9Ibm6CSDRYNDDANBa5X8QASpGd0gzAs2qAHSrAKAJwCgC02ipbk0r2BijDQDjzbJHbwGd/0EEpjDEykZAH21A4vmQ6kEADAE4cdMFWblVTgJNwHQyjwFgasAoAhypWTIHAzCY52phADrTCVMB+LMhAEYX5fyQCnyaAJzNbMS6vqCWESawQo6HboGTRczQgXajAExtfNWyAHSYAGi3IIkAMDlp5ycAwFDGR5VqTjha1MRdAdELnR8C4J5wZa4E5MYAUL20MSjkzw4DAThtBAAGqYrUA4PVxLvmzISuQS8A44uwoCu2y8nUwuA6jxZIhAH4tAGoDF+QrVgqkgxACAFWxLLDyQBsTwKcJXL6cJhET3BLAABLWzsanI2zfwCs1i7GWtfkB3dEyAvABzoAwOLmvlCYX1di3KgVepV0BIDPTQFQzmyPIJDZHxSoA6YKUCwASAIAZPxqkgjALw8AFB+ApVqDU6LCkyPklIByRQByQZYGIJIY0gGgKDGxhNfgYgCYInCm23gNRoLCCwJgeIOh5/CmIkKLqYAhAp1RLoUWEarXAsBAoDMEsMYCgK1zC/gSpGNWYt2gqJzpCDwGgIYAVWsEVs8L6DOfVwNAQcC0gWLdGhF4amxZAC4e4acGQI1yCz7lHgSVyd3ShELxA7kbgOYHWkEwAPRX9zkIAFZiKHtfflwAGICLS/RrCK4wNADk0kaAwAFQysY5kg18e4IRmAMA8xRJrdE+OFcHyGO3wB0BtUAPo04wm7kCqW+N5y3nbas2hZM0AEYNmKJqa3cMNMBCQSsmaLTPC1UskgFgY6UoX3+KYjlDBxwDv3oMDABoigCgNQwkzw3xpEZYS4zUGBSAyt2YtRL/mg60Eckn/syQco3CAKCWABCchgmgDtz5rxOSozEAzB9KkNrG8gRXgOVLATDyT7EbB42uKRKCgGnVAecbmQUSQQCGRvLJBVAxR2kdfTfXYXqnpevyXwHa532PIOX8Na3DGiTimp8a8PDC7fMkHhVWXEDFABB93O56GqBXTFO/k2uOz5gJgOoCKy6AMUx63QECsAEagO5xGABKAzlXLpkab4qINGw5AfXOVjMBUPivC48ArD1LDjJGkMEACDyHqZ//gmAKgCECHDjzrUqeIaK3zuvaJlCnyQPmKNnDgc7p1yD18o+7T6IBiEBAA/xjdPyTE3T+9bVqKBtVosMUmV8AgABo7BvrCvQrFmOgYHSa3r1rrArOD7AGKXnYt3oUGbIAmBN1W3/zdF8aXrnnB+jXYA8AtWcoWQibC0WaDNkK2GaAK4p/9vYLGADYAzPuoZPgDYO1VSw8U5mDWmdtAFyD1DzqhTtS05gn5RPSNAAos7h3LZw07ass/6JgoCtBN2d+gGEEfTXFJFqAXuIrgWEIZwDgYL8TdpzN/dWy/Gd9O2iMluYuOX0AgNuOOhL3MBG9IRlAgHnbJmEA9ENnrWALp/mWEMj9CLSQ5mkfAMOCQvj5Y1kCBwLGmKv/gG+BsZuAawlVdYaiCK9mRRCC0o50E6N665wCAKu5v958kv8vPwINqhlQZ5/y3IuAGwDGebDePqT/eHO2/0qvHWBeBNwAxDaUmPyzjSwakM550dpMce8sMV0CCshICs33dG1aKpENodIPKNTO2WzqHP7OAwD49iww+6f0zUgWBBk6AtRI+06ds3rv7FDnAVABa0T5VKcqLNc4+7Mq+28OBPh0bX/lwfQ4AQHQ0tC8dTMDX2bv2DKQsw/Pb+66M9tpcDIwx6xVZthJeOz40CQEofH6bOy4ENdd9Jx/eNKMtpbrATJ7ISO+Uzz8lsRbInKL8hBALZ2F4JezTt1cuvq2AQT6pdPEcVn1u0OC7QbD8pHajawNHMN1CDPX4m06LkYQvGPsFu1iF2cXtpKJeOqrGOSeyLayejx3Snq814R4y8tq33dzbCvg2j78Ze7TSSgsrZ22g/vLbtGXr2fu/evOuKZDJjSuuHP1fHihKWLBxHQdSg8E941J/n1i6l94Dj9amVpjm0G3Goz33rAyicRE3+M80dg6a4xR41BbOEQ7RLCS/rpvzP/dImpJGLYORITgdjMyxh0wCH4dMRH4RogdWX/EbLoQjLGMK3VX6j+MfQNsnevqI2a9tjAOQRIx6DZvtgkAonrwHPYJSgPN8yFgbUJTUr0lAJaBANyYpUYWtgLAErYgrT11ewA8LAZp7al8gwBcIJAvDsBDGKQBUG8VgAQQrluEy9TGNKRO6qTQ+R0EGeS9tO3GXABktk3675W/Cw4KEJdPyrIsVUcS1pln0/fmAfijcOn0oa3ACptpA8tss/TWhHg3AaAJ7embtoFJryk5Swc2EhBZAoBylg6gNNKuEF3lcy7Bnw6AnCECHDFF/lQdgIrAngQAvtzckxcpsaLizxEBBkgttRsooX9ekqmOAtDmexKAiwg00kIAbAB3IQBmnjFcQ8e30D3w5FASgy94ldk+SOZ5pDWtT7ZaZQTZXggUIbersH6+BfQicO8jCNfQyGw/5IgoU9ZxIW6jydrWlVPcE//vnpj6NcXszadme6LmPTmanO3HAHi1IMz/7igFAbm7809DoMx2ShLK//teEShfVvzBEMhs91S+Nvs3COSL2T4nBtLOJb8MjTauvGZXlXTqK2HQZAcddNBBBx100EEHHXTQQQcddNBBBx30MP0fDWcMg7YAahIAAAAASUVORK5CYII='}:replacement.has(skin.id)?{...skin,src:replacement.get(skin.id)}:skin);
    }

    // Every NEXUS-authored skin gets the same two small, rounded hands as
    // the Happy Face reference. Keep original artwork, dimensions and IDs.
    // The catalog uses the native right-facing drawing convention.
    const nxHatRasterHands={arctic:'#f0f3f7',explorer:'#e4cbaa',festive:'#f1e8e4',royal:'#edf1f3',shadow:'#56a9bd'};
    function nxHatHandColor(svg,id){
        if(!svg)return nxHatRasterHands[id]||'#e3d3b3';
        const raw=svg.match(/\bfill="(#[0-9a-f]{6}|#[0-9a-f]{3})"/i)?.[1];
        if(!raw)return '#e3d3b3';
        let rgb=raw.slice(1);if(rgb.length===3)rgb=rgb.split('').map(x=>x+x).join('');
        const n=parseInt(rgb,16),v=[n>>16&255,n>>8&255,n&255],lift=(v[0]+v[1]+v[2])/3<85?.16:.06;
        return '#'+v.map(x=>Math.round(x+(255-x)*lift).toString(16).padStart(2,'0')).join('');
    }
    function nxHatHandsLayer(fill){
        // Native art faces along +X. Two solid rounded paws, matched to the
        // skin palette, are separated symmetrically around the avatar.
        return '<g data-nx-hands="2" fill="'+fill+'" stroke="#2b3030" stroke-width="8" stroke-linejoin="round"><circle cx="181" cy="51" r="25"/><circle cx="181" cy="205" r="25"/></g>';
    }
    function nxHatWithHands(skin){
        if(!skin||skin.id==='original'||skin.community||skin.authorSource==='players'||skin.nxHands===2)return skin;
        const src=skin.src;
        if(typeof src!=='string')return skin;
        const prefix='data:image/svg+xml;charset=utf-8,';
        let svg='',width=256,height=256,body='';
        if(src.startsWith(prefix)){
            try{svg=decodeURIComponent(src.slice(prefix.length));}catch{return skin;}
            // Embed the original SVG as vector markup, not an external URL.
            const root=svg.match(/^<svg\b[^>]*>/i)?.[0];
            if(!root||!/<\/svg>\s*$/i.test(svg))return skin;
            width=Number(root.match(/\bwidth="(\d+)"/)?.[1])||256;
            height=Number(root.match(/\bheight="(\d+)"/)?.[1])||256;
            // Keep the source's viewBox and coordinates. The outer viewport
            // stays identical in aspect ratio and size to the old texture.
            body=svg;
        }else if(/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/.test(src)){
            // The five legacy winter images are 96x96. Inline raster data
            // avoids cross-origin requests and remains clipboard-exportable.
            width=height=96;
            body='<image href="'+src+'" xlink:href="'+src+'" x="0" y="0" width="'+width+'" height="'+height+'"/>';
        }else return skin;
        const hand=nxHatHandsLayer(nxHatHandColor(svg,skin.id));
        const art='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+body+'<g transform="scale('+(width/256)+' '+(height/256)+')">'+hand+'</g></svg>';
        return {...skin,src:prefix+encodeURIComponent(art),nxHands:2};
    }
    function nxHatHandsCollection(list){return list.map(nxHatWithHands);}

    const nxHatCatalog=new Map([[1,nxHatHandsCollection(nxRefreshHatArtwork('bush',nxBushArtwork()))],[4,nxHatHandsCollection(nxCrystalArtwork())],[5,nxHatHandsCollection(nxRefreshHatArtwork('spike',nxSpikeArtwork()))],[14,[]]]);
    const nxHatImages=new Map(),nxHatBitmapSources=new WeakMap(),nxNativeHatAssets=new Map();
    // The global community catalog is independent of the local collection.
    // Saved entries are IDs, while remote appearances are fetched on demand.
    const nxCommunityCache=new Map(),nxCommunityJobs=new Map(),nxCommunityRetry=new Map(),nxCommunityQueue=[];
    let nxCommunityActive=0,nxCommunityBasePromise=null;
    const nxCommunityId=id=>typeof id==='string'&&/^u-[a-f0-9]{32}$/.test(id);
    const nxCommunityHat=id=>Number.isInteger(id)&&((id>=1&&id<=11)||id===14);
    function nxCommunityMeta(data){
        if(!data||!nxCommunityId(data.id)||!nxCommunityHat(data.hat)||typeof data.label!=='string'||data.label.length<1||data.label.length>32||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(data.label))return null;
        return {id:data.id,hat:data.hat,label:data.label};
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
        }
        cfg.communitySkins=saved;save();
        if(!on){nxHatShopUi();patchWinterHatUi();publishPeerPosition(performance.now());}
    }
    // Forget a deleted public texture locally, including any equipped copy.
    function nxCommunityForget(id){
        const owned=nxCommunityOwned().find(x=>x.id===id);
        nxCommunityCache.delete(id);nxHatImages.delete(id);winterHatImages.delete(id);
        nxCommunityRetry.set(id,Date.now()+60000);
        if(owned)nxCommunitySetOwned(owned,false);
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
        const now=performance.now(),hat=ownPosition.hat,session=ws&&hatSessions.get(ws),id=hat===(session?.winterId||14)?14:hat;
        const old=nxCommunityFitSamples.get(id);
        if(old?.body&&old.life===creatorLife&&now-old.at<600)return;
        if(nxCommunityBodySample?.frameNo===nxCommunityFrame&&nxCommunityBodySample.life===creatorLife&&now-nxCommunityBodySample.at<50)return;
        if(!nxCommunityBodyAsset(img.currentSrc||img.src||''))return;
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
                try{
                    const base=await nxCommunityBase(),data=await nxCommunityFetch(base+'/skins/'+job.id);
                    const meta=nxCommunityMeta(data);
                    if(!meta||meta.id!==job.id)throw Error('Invalid skin');
                    if((nxCommunityRetry.get(job.id)||0)>Date.now()){job.resolve(null);return;}
                    const record=nxCommunityCacheRecord(meta,data.png);
                    nxCommunityRetry.delete(job.id);job.resolve(record);
                    if(cfg.hatSkins?.[record.hat]===record.id||record.hat===14&&cfg.winterHatSkin===record.id){nxHatShopUi();patchWinterHatUi();}
                }catch(error){
                    if(error?.status===404)nxCommunityForget(job.id);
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
        const gear=exact[0].gear;
        if(!Array.isArray(gear)||gear[0]!==hat||!nxCommunityId(gear[1]))return null;
        return nxCommunityLookup(gear[1],hat)?.id||null;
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
        const session=ws&&hatSessions.get(ws),winterId=session?.winterId||14;
        if(id===winterId){const winter=selectedWinterSkin();if(winter.community)return [14,winter.id];}
        const skin=nxHatChoice(id);
        return skin&&id>=1&&id<=11?[id,skin.id]:null;
    }
    function nxPeerSkinForWearer(id,wearer,self,own,peers,now){
        if(!wearer)return null;
        if(wearer.id===self)return own?.hat===id?nxHatChoice(id)?.id||null:null;
        if(wearer.hat!==id)return null;
        const exact=[...peers.values()].filter(p=>validGamePlayerId(p.gameId)&&p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500);
        if(exact.length!==1)return null;
        const gear=validatedPeerGear(exact[0].gear);
        if(gear?.[0]!==id)return null;
        return nxCommunityId(gear[1])?nxCommunityLookup(gear[1],id)?.id||null:gear[1];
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
    function nxHatDraw(ctx,img,args){
        const id=nxHatAssetId(img);
        if(id===null||id===14)return null;
        let skinId=nxHatChoice(id)?.id,draft=null;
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
        if(mapped&&!shop&&id===5&&skinId==='spike-rhino-beetle')return {image,args:nxFitHappyFace(mapped,image.naturalWidth,image.naturalHeight)};
        if(mapped&&!shop&&nxCommunityId(skinId)){
            const turned=nxCommunityWorldTurn(mapped,image.naturalWidth,image.naturalHeight);
            if(turned)return {image,...turned};
        }
        return mapped?{image,args:mapped}:null;
    }
    // Keep the Happy Face sprite closer to the native hat footprint to
    // reduce overlap with held weapons. Shop and clipboard art are unchanged.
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
    const ALL_WINTER_SKINS=Object.freeze(nxHatHandsCollection(WINTER_HAT_SKINS));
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
        if(exact.length===1){const gear=exact[0].gear;if(gear?.[0]===14&&nxCommunityId(gear[1]))return nxCommunityLookup(gear[1],14)?.id||'original';return validWinterSkin(exact[0].hatSkin)?exact[0].hatSkin:'original';}
        if(exact.length>1)return 'original';
        // Old clients without a game ID remain compatible with the original
        // conservative coordinate matching. Do not mix in other explicit IDs.
        const legacy=new Map([...peers].filter(([,p])=>!validGamePlayerId(p.gameId)));
        const matches=matchNexusPlayers(targets,legacy,now,self);
        for(const [id,target] of matches)if(target.id===wearer.id){
            const peer=legacy.get(id);
            return validWinterSkin(peer?.hatSkin)?peer.hatSkin:'original';
        }
        return 'original';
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
        let skinId=selectedWinterSkin().id,draft=null;
        if(!shopCanvas){
            const matrix=ctx.getTransform(),scale=Math.sqrt(Math.abs(matrix.a*matrix.d-matrix.b*matrix.c));
            const cx=x+dw/2,cy=y+dh/2;
            const screenX=matrix.a*cx+matrix.c*cy+matrix.e,screenY=matrix.b*cx+matrix.d*cy+matrix.f;
            const W=ctx.canvas.width,H=ctx.canvas.height,nativeId=(ws&&hatSessions.get(ws)?.winterId)||14;
            const wearer=nxCommunityOwnWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,nativeId,winterPositionHistory,winterRenderTracks)||
                resolveWinterWearer(playerDirections,ownPosition,screenX,screenY,W,H,scale,myId,now,winterPositionHistory,winterRenderTracks);
            if(!wearer){hatSkinUnmatched++;return null;}
            const peers=cfg.nexusPeers&&cfg.nexusPublicConsent&&peerSocket?.readyState===1?nexusPeers:new Map();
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
        setText(section.querySelector('.aio-hat-selected'),'Selected: '+skin.label);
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
    function createCommunityHatStore(onChange){
        const panel=document.createElement('div');panel.className='aio-community-store';panel.hidden=true;
        const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
        const button=text=>{const b=make('button','aio-skin-tab',text);b.type='button';return b;};
        const heading=make('h3','aio-skin-heading','Community skins');
        const filter=make('select','aio-community-input');
        for(const [id,name] of NX_HAT_FAMILIES){const option=make('option','',name);option.value=id;filter.append(option);}
        const reload=button('Refresh'),openUpload=button('Publish skin');
        const toolbar=make('div','aio-community-toolbar');toolbar.append(filter,reload,openUpload);
        const status=make('div','aio-hat-selected'),grid=make('div','aio-skin-grid'),pager=make('div','aio-community-toolbar');
        const prev=button('‹'),next=button('›'),pageLabel=make('span','aio-hat-selected');pager.append(prev,pageLabel,next);
        let entries=[],page=0,loaded=false,request=0,opened=false;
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
            const hat=Number(filter.value),session=ws&&hatSessions.get(ws),actual=ownPosition?.hat;
            if(!alive||!(actual===hat||hat===14&&actual===(session?.winterId||14))){status.textContent='Equip the selected native hat in a match first.';return;}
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
        editor.append(name,file,backgroundTools,guide,preview,fitInfo,controls,reset,test,notice,editButtons);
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
            const hat=Number(filter.value),items=nxSkinSort(entries.filter(x=>x.hat===hat),hat),pages=Math.max(1,Math.ceil(items.length/12));
            page=Math.max(0,Math.min(pages-1,page));grid.replaceChildren();
            prev.disabled=page===0;next.disabled=page>=pages-1;pageLabel.textContent=(page+1)+' / '+pages;
            for(const meta of items.slice(page*12,page*12+12)){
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
                const star=nxSkinStar(meta.hat,meta.id,meta.label,()=>{page=0;onChange();render();});
                tile.append(star,img,label,toggle,edit);
                if(secretAuthorized&&secretToken()){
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
                nxCommunityLoad(meta.id).then(record=>{if(img.isConnected&&record?.hat===meta.hat)img.src=record.src;});
            }
            if(loaded&&!items.length)grid.append(make('span','aio-hat-selected','No community skins yet'));
        }
        async function refresh(){
            const token=++request;status.textContent='Loading…';
            try{
                const base=await nxCommunityBase(),result=await nxCommunityFetch(base+'/skins');
                if(result?.version!==1||!Array.isArray(result.skins)||result.skins.length>200)throw Error('Community store unavailable');
                if(token!==request)return;
                entries=result.skins.map(nxCommunityMeta).filter(Boolean);loaded=true;status.textContent='';render();
            }catch(e){if(token===request)status.textContent=e.message;}
        }
        filter.addEventListener('change',()=>{stopTest();page=0;render();draw();});
        reload.addEventListener('click',refresh);prev.addEventListener('click',()=>{page--;render();});next.addEventListener('click',()=>{page++;render();});
        openUpload.addEventListener('click',()=>{editor.hidden=!editor.hidden;if(!editor.hidden)draw();});
        cancel.addEventListener('click',()=>{stopTest();editor.hidden=true;});
        publish.addEventListener('click',async()=>{
            if(publish.disabled||!inputImage)return;
            const label=name.value.trim(),hat=Number(filter.value);
            if(!label||label.length>32||!nxCommunityHat(hat)){status.textContent='Choose a hat and a skin name';return;}
            draw();
            const rgba=output.getContext('2d').getImageData(0,0,128,128).data;
            let transparent=0,visible=0;for(let i=3;i<rgba.length;i+=4){if(rgba[i]<20)transparent++;if(rgba[i]>100)visible++;}
            if(transparent<164||visible<164){status.textContent='Use a transparent image with a visible hat';return;}
            let png;try{png=nxCommunityWriteLayout(output.toDataURL('image/png').split(',')[1],editorLayout());}catch(e){status.textContent=e.message;return;}
            publishing=true;publish.disabled=true;updateBackgroundButtons();status.textContent='Publishing…';
            try{
                const base=await nxCommunityBase(),result=await nxCommunityFetch(base+'/skins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,hat,png})});
                const meta=nxCommunityMeta(result);if(!meta||meta.hat!==hat)throw Error('Invalid publication');
                nxCommunityCacheRecord(meta,png);stopTest();editor.hidden=true;await refresh();status.textContent='Published';
            }catch(e){status.textContent=e.message;}finally{publishing=false;publish.disabled=!inputImage;updateBackgroundButtons();}
        });
        panel.append(heading,toolbar,editor,status,grid,pager);
        panel.open=()=>{panel.hidden=false;if(!opened){opened=true;refresh();}else render();if(!editor.hidden)draw();};
        return panel;
    }

    function createHatSkinSection(){
        const section=document.createElement('section');section.id='aio-hat-skins';section.dataset.aioGroup='Hat skins';section.className='aio-appearance-section';
        const title=document.createElement('h3');title.className='aio-skin-heading';title.textContent='Hat skins';
        const tabs=document.createElement('div');tabs.className='aio-skin-tabs';tabs.style.cssText='display:flex;flex-wrap:wrap;gap:6px';
        const status=document.createElement('p');status.className='aio-hat-selected';
        const grid=document.createElement('div');grid.className='aio-skin-grid';
        const sources=document.createElement('div');sources.className='nx-skin-sources';sources.setAttribute('aria-label','Skin source');
        let source=['all','ai','players'].includes(cfg.hatSkinSource)?cfg.hatSkinSource:'all',active=1;
        for(const [id,label] of [['all','All'],['ai','AI'],['players','Players']]){const tab=document.createElement('button');tab.type='button';tab.className='aio-skin-tab';tab.dataset.nxSkinSource=id;tab.textContent=label;tab.addEventListener('click',()=>{source=id;cfg.hatSkinSource=id;save();render();});sources.append(tab);}
        const communityButton=document.createElement('button');communityButton.type='button';communityButton.className='aio-skin-tab';communityButton.textContent='Community';
        const community=createCommunityHatStore(()=>render());
        communityButton.addEventListener('click',()=>{const show=community.hidden;tabs.hidden=status.hidden=grid.hidden=sources.hidden=show;communityButton.textContent=show?'My skins':'Community';if(show)community.open();else{community.hidden=true;render();}});
        section.nxRefreshGlobal=()=>{source=['all','ai','players'].includes(cfg.hatSkinSource)?cfg.hatSkinSource:'all';render();};
        function render(){
            syncTabs();
            for(const b of tabs.children)b.setAttribute('aria-pressed',String(Number(b.dataset.hatId)===active));
            grid.replaceChildren();
            const ownCommunity=nxCommunityOwned().filter(x=>x.hat===active).map(meta=>({...meta,community:true,src:nxCommunityLookup(meta.id,meta.hat)?.src}));
            const all=[...(active===14?ALL_WINTER_SKINS:[{id:'original',label:'Original'},...(nxHatCatalog.get(active)||[])]),...ownCommunity];
            const skins=nxSkinSort(nxSkinFilter(all,source),active);
            for(const b of sources.children)b.setAttribute('aria-pressed',String(b.dataset.nxSkinSource===source));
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
                actions.append(nxSkinStar(active,skin.id,skin.label,render),createHatCopyButton(image,skin.label));
                if(skin.community){const remove=document.createElement('button');remove.type='button';remove.className='aio-skin-copy aio-community-remove';remove.textContent='×';remove.title='Remove from collection';remove.setAttribute('aria-label',remove.title);remove.addEventListener('click',e=>{e.stopPropagation();nxCommunitySetOwned(skin,false);render();});actions.append(remove);}
                tile.append(card,actions);grid.append(tile);
            }
            if(!skins.length){const empty=document.createElement('p');empty.className='aio-hat-selected';empty.textContent=source==='players'?'Add skins from Community.':'No skins in this category';grid.append(empty);}
            status.textContent='Selected: '+(all.find(x=>x.id===selected)?.label||'Original');
        }
        function syncTabs(){
            const owned=nxCommunityOwned();
            const ids=NX_HAT_FAMILIES.filter(([id])=>id===14||nxHatCatalog.get(id)?.length||owned.some(x=>x.hat===id));
            if(!ids.some(([id])=>id===active))active=1;
            const key=ids.map(([id])=>id).join(',');if(tabs.dataset.hats===key)return;tabs.dataset.hats=key;tabs.replaceChildren();
            for(const [id,name] of ids){const tab=document.createElement('button');tab.type='button';tab.className='aio-skin-tab';tab.dataset.hatId=id;tab.textContent=name;tab.addEventListener('click',()=>{active=id;render();});tabs.append(tab);}
        }
        section.append(title,communityButton,sources,tabs,status,grid,community);render();return section;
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

    function setupCanvasTheme(){
        const proto=window.CanvasRenderingContext2D?.prototype;
        if(!proto||proto.__nxSlateInstalled)return;
        Object.defineProperty(proto,'__nxSlateInstalled',{value:true});
        const orig={};
        const nativeCosmeticRotate=proto.rotate;
        for(const name of ['clearRect','beginPath','rect','roundRect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','arcTo','arc','ellipse','closePath','fill','stroke','fillRect','strokeRect','drawImage','fillText','strokeText'])if(typeof proto[name]==='function')orig[name]=proto[name];
        const paths=new WeakMap(), frames=new WeakMap(), assets=new WeakMap(), pathObjects=new WeakMap();
        const spriteRecords=new WeakMap(), spriteCopies=new WeakMap(), nameplateBitmaps=new WeakMap();
        let spriteSerial=0;
        const previousBitmap=window.createImageBitmap;
        if(typeof previousBitmap==='function')window.createImageBitmap=function(source,...args){
            const result=Reflect.apply(previousBitmap,this,[source,...args]);
            const rec=spriteRecords.get(source)||nameplateBitmaps.get(source);
            if(!rec||rec.mixed||!rec.draws.length||rec.draws.some(d=>d.text!==rec.draws[0].text)||args.length>1)return result;
            const label=rec.draws[0].text;
            return result.then(bitmap=>{nameplateBitmaps.set(bitmap,{w:bitmap.width,h:bitmap.height,mixed:false,draws:[{text:label}]});return bitmap;});
        };
        function smallSource(c){return c&&c.id!=='game-canvas'&&c.width>0&&c.height>0&&c.width<=1600&&c.height<=500&&c.width*c.height<=250000;}
        function spriteRecord(ctx){
            const c=ctx.canvas;if(!smallSource(c))return null;
            let rec=spriteRecords.get(c);
            if(!rec||rec.w!==c.width||rec.h!==c.height){rec={w:c.width,h:c.height,revision:++spriteSerial,draws:[],mixed:false};spriteRecords.set(c,rec);}
            return rec;
        }
        function markSprite(ctx){const rec=spriteRecord(ctx);if(rec){rec.mixed=true;rec.revision=++spriteSerial;}}
        function recordText(ctx,name,text,x,y,rest){
            const rec=spriteRecord(ctx);if(!rec)return;
            rec.revision=++spriteSerial;
            if(rec.draws.length>=24){rec.mixed=true;return;}
            const font=ctx.font,transform=ctx.getTransform();
            if(typeof text!=='string'&&typeof text!=='number'){rec.mixed=true;return;}
            rec.draws.push({name,text:String(text),x,y,rest,font,transform,align:ctx.textAlign,baseline:ctx.textBaseline,fill:ctx.fillStyle,stroke:ctx.strokeStyle,width:ctx.lineWidth,alpha:ctx.globalAlpha,direction:ctx.direction,join:ctx.lineJoin});
        }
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
            const c=this.canvas;if(c?.id==='game-canvas')nxCommunityFrame++;if(smallSource(c)){
                const [x,y,w,h]=args;
                if(x<=0&&y<=0&&x+w>=c.width&&y+h>=c.height)spriteRecords.delete(c);else markSprite(this);
            }
            if(active(this))frames.delete(this);
            return orig.clearRect.apply(this,args);
        };
        if(orig.beginPath)proto.beginPath=function(...args){
            if(active(this))paths.set(this,newPath());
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
            if(this.canvas?.id==='game-canvas')nxCommunityCaptureBody(this,img,args);
            const cosmetic=winterHatDraw(this,img,args)||nxHatDraw(this,img,args);
            if(cosmetic){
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
                recordText(this,name,text,x,y,rest);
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
        return JSON.stringify({version:NX_VERSION,serverSwitch:{...switchStats},theme:cfg.gameTheme,hatSkin:cfg.winterHatSkin,hatSkinDraws,hatSkinUnmatched,gameVisible:hudPlaying,canvases:[...hudStats.canvases],drawCalls:hudStats.calls,restyledPanels:hudStats.rectangles,restyledImages:hudStats.images,restyledText:hudStats.text,spritePanels:hudStats.spritePanels,resourcePanels:hudStats.resourcePanels,cachedPanels:hudStats.cachedPanels,textSprites:hudStats.textSprites,nativeTooltipPaints:hudStats.nativeTooltipPaints||0,unmatchedStyles:[...hudStats.unmatched],path2D:hudStats.path2D,contextTypes:[...hudStats.contexts],zones:hudStats.zones,uiAssets:[...hudStats.assets],styles:[...hudStats.styles],dom},null,2);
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
        if(e.isTrusted)holdSpinMouse={x:e.clientX,y:e.clientY};
    },true);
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
            const prior=modified.get(this),padAim=nxPadVisualAim(),mouseAim=padAim?null:nxHoldMouseVisual(performance.now());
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
                nxPadVisualStats.draws++;nxPadVisualStats.lastAt=now;nxPadVisualStats.lastNative=angle;nxPadVisualStats.lastApplied=result.angle;nxPadVisualStats.swing=result.swing;nxPadVisualStats.kind='rotate';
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
            const pad=nxPadVisualAim(),mouse=pad?null:nxHoldMouseVisual(performance.now());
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
    document.addEventListener('visibilitychange',()=>{stop();if(document.hidden)attacking=false;});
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
            if (group.id==='aio-options' || group.id==='aio-slate-nav' || group.id==='aio-slate-top' || group.dataset.aioGroup) continue;
            const header=[...group.children].find(el=>/^(Graphics|Texture Packs|Keybinds|Audio|Sound|Controls|General|Gameplay|Interface|Language)$/i.test(el.textContent.trim()));
            if (header) collapseGroup(group,header.textContent.trim(),header);
        }
    }
    function setText(el, value) { if (el && el.textContent !== value) el.textContent = value; }
    function syncUI() {
        const root=get('aio-options'); if (!root) return;
        const check=root.querySelector('#aio-power'); if (check) check.checked=cfg.autoPowerMill;
        const pauseCheck=root.querySelector('#aio-pause-players'); if (pauseCheck) pauseCheck.checked=cfg.pauseForPlayers;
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
        const bgCheck=root.querySelector('#aio-peer-background');if(bgCheck)bgCheck.checked=!!cfg.nexusBackground;

        const state=!secretAuthorized?'Locked':!cfg.autoPowerMill?'Disabled':!alive?'Waiting for a match':!power?'Waiting for PowerMill upgrade':cfg.pauseForPlayers && nearby>0?'Paused · '+nearby+' nearby player(s)':cfg.pauseForPlayers && nearby===0 && waitingAfterPlayers()?'Paused · '+Math.max(0,(2000-(performance.now()-(clearSince??performance.now())))/1000).toFixed(1)+' s':playersBlocked()?'Waiting for player detection':(attacking||autoAttacking)?'Paused · attacking':effectiveMillCount()>=MILL_LIMIT?(millCount===null?'Estimated mill limit reached · awaiting counter':'PowerMill limit reached (8/8)'):restoreFault?'Paused · select a weapon manually':manualSelection||performance.now()<manualUntil?'Paused · manual selection':batchPending?'Waiting for placement confirmation':performance.now()<retryAt?'Paused · placement retry':!movement?'Waiting for movement':millLastTry&&ownPosition&&ownPosition.x===millLastTry.x&&ownPosition.y===millLastTry.y?'Waiting for next position':'Ready to place';
        setText(root.querySelector('#aio-status'),state);
        root.querySelectorAll('[data-aio-bind]').forEach(b=>setText(b,capture===b.dataset.aioBind?'Press a key':keyLabel(cfg[b.dataset.aioBind])));
    }
    // Creator authentication: no password or private feature implementation is bundled.
    const SECRET_ENDPOINT='https://nexus-peer-relay.kurofunways.workers.dev/secret/';
    const SECRET_STORAGE='NEXUS.creator.session.v1';
    let secretAuthorized=false,secretBusy=false,secretEpoch=0;
    let secretModule=null,secretModuleAttempt=null,secretModuleStatus='Waiting for private module',secretModuleRevision=0,secretModuleVersion='',secretModuleStaged=null,secretModuleQuietSince=null;
    let creatorLife=0,creatorFood=null,creatorUsedSnapshot=-1,creatorMode=null,creatorPending=null,creatorFoodResult='idle',creatorFoodSerial=0,creatorFoodResultAt=0,creatorFoodServer=null,creatorFoodServerAt=0,creatorClown=false,creatorLastEatAt=-Infinity;
    const creatorTiming={foreground:{n:0,total:0,maxLate:0,maxGap:0},background:{n:0,total:0,maxLate:0,maxGap:0}};
    let creatorTimingLast=null;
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
        const fallback=creatorRateAllows(scan.health,now,scan.directions);
        const info={health:scan.health,now,hidden:document.hidden,mode:creatorHealMode(),holdMs:creatorFoodHoldMs(),
            lastEatAt:creatorLastEatAt,players:scan.directions.map(p=>({id:p.id,item:p.item,hat:p.hat,distance:p.distance}))};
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
    function creatorTimingUI(){
        const el=get('nx-heal-timing');if(!el||document.hidden)return;
        const line=(name,v)=>name+': '+(v.n?Math.round(v.total/v.n)+' ms avg hold, +'+Math.round(v.maxLate)+' ms max delay ('+v.n+' eats)':'no eats')+' · max packet gap '+Math.round(v.maxGap)+' ms'+(v.sources?' · tab/worker/packet/runtime '+v.sources.tab+'/'+v.sources.worker+'/'+v.sources.packet+'/'+v.sources.runtime:'');
        const content=line('Foreground',creatorTiming.foreground)+'\n'+line('Background',creatorTiming.background);
        if(el.textContent!==content)el.textContent=content;
    }
    // Auto healing is network-driven, including in an inactive tab.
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
    function creatorHealInterval(health,mode=creatorHealMode()){
        if(mode==='frequency')return 400;
        if(!Number.isFinite(health))return 400;
        return health<=35?180:health<=50?260:400;
    }
    function creatorRateAllows(health,now,players=[]){
        if(!Number.isFinite(health)||health<=0)return false;
        // Never delay an already requested survival heal. The private
        // module owns the decision to heal; this is only an extra rate gate.
        // Worst nominal Katana tier is 48.5 HP; round up for health encoding.
        const nearbyCount=players.filter(p=>Number.isFinite(p.distance)&&p.distance<=180).length;
        const survivalLimit=nearbyCount>=2?80:49;
        if(health<=survivalLimit)return true;
        return now+creatorFoodHoldMs()>=creatorLastEatAt+creatorHealInterval(health);
    }
    // Optional locally installed creator modules. No private policy is bundled.
    function creatorFrame(scan,now){
        if(!secretAuthorized||!secretModule||!alive||!scan||creatorPending||qOneDown)return;
        const frame=snapshot,life=creatorLife,socket=ws;
        const timing=creatorTiming[document.hidden?'background':'foreground'];
        const detail={life,frame,now,health:scan.health,clown:scan.clown,food:creatorFood,foodResult:creatorFoodResult,foodSerial:creatorFoodSerial,foodResultAt:creatorFoodResultAt,foodServer:creatorFoodServer,foodServerAt:creatorFoodServerAt,runtimeApi:1,selfHat:scan.hat,holdMs:creatorFoodHoldMs(),hidden:document.hidden,packetGap:timing.recentGap||0,actualHold:timing.recentHold||0,mode:creatorMode||currentMode(),
            inventory:inventory.slice(),heldItem,players:scan.directions.map(p=>({id:p.id,item:p.item,hat:p.hat,distance:p.distance})),
            useItem:(id,cost)=>creatorRuntimeRate(scan,performance.now())&&creatorUseItem(id,cost,frame,life,socket)};
        try{secretModule.tick(detail);}catch{secretModuleSetStatus('Private module runtime error');secretModule=null;secretModuleRevision=0;}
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
    function creatorUseItem(id,cost,frame,life,socket,manual=false){
        if(creatorPending||(!manual&&(!secretAuthorized||creatorMode!=='sandbox'||creatorClown))||!alive||frame!==snapshot||life!==creatorLife||socket!==ws||
            (!manual&&creatorUsedSnapshot===frame)||creatorBlocked(manual)||(manual&&capture)||creatorManualConflict(manual)||millJob||
            ws?.readyState!==1||ws.bufferedAmount>=2048||!isFoodItem(id)||!inventory.includes(id)||
            !Number.isInteger(cost)||cost<1||creatorFood===null||creatorFood<cost||
            !Number.isInteger(heldItem)||isFoodItem(heldItem)||!inventory.includes(heldItem))return false;
        const direction=aim||serverAim;if(!direction)return false;
        const now=performance.now();
        const job={id,cost,restore:heldItem,life,socket,manual,serial:creatorFoodSerial+1,direction:direction.slice(),timer:null,due:Infinity};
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
        creatorPending=null;creatorClearClock(job);
        try{
            send(19,...(aim||serverAim||job.direction));
            creatorFood-=job.cost;creatorFoodResult='sent';creatorFoodResultAt=performance.now();creatorLastEatAt=creatorFoodResultAt;if(!job.manual){creatorTimingEat(job,creatorFoodResultAt,document.hidden,source);creatorRuntimeCall('onResult',[creatorRuntimeInfo(job),{result:'sent',source}],null);}
        }catch{creatorFoodResult='cancelled';creatorFoodResultAt=performance.now();}finally{try{creatorRestoreFood(job);}catch{}}
    }
    function secretToken(){try{return localStorage.getItem(SECRET_STORAGE)||'';}catch{return '';}}
    function secretStore(token){try{if(token)localStorage.setItem(SECRET_STORAGE,token);else localStorage.removeItem(SECRET_STORAGE);}catch{}}
    function secretModuleSetStatus(text){
        secretModuleStatus=text;
        const el=get('nx-creator-module-status');if(el&&el.textContent!==text)el.textContent=text;
    }
    function secretMountModule(section){
        if(!secretAuthorized||!section||!secretModule)return false;
        try{
            secretModule.mount(section);
            if(!section.querySelector('#nx-heal-mode')){
                const row=document.createElement('label');row.className='aio-row';row.style.cssText='flex-wrap:wrap;';
                const title=document.createElement('span');title.textContent='Healing method';
                const select=document.createElement('select');select.id='nx-heal-mode';select.className='aio-bind';
                for(const [value,label] of [['adaptive','Adaptive delay'],['frequency','Frequency control']]){
                    const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);
                }
                select.value=creatorHealMode();select.style.cssText='max-width:100%;background:#35424a;color:#e3e9ec;';
                select.setAttribute('aria-label','Healing method');
                const desc=document.createElement('div');desc.style.cssText='font:11px system-ui;color:#aab8bf;padding:2px 3px 8px;';
                const refresh=()=>{desc.textContent=creatorHealMode()==='frequency'?'400 ms preferred interval; survival heals take priority.':'180 / 260 / 400 ms preferred interval, based on HP; survival heals take priority.';};
                select.addEventListener('change',()=>{cfg.creatorHealMode=creatorHealMode(select.value);refresh();save();});
                refresh();row.append(title,select);
                const heal=section.querySelector('#nx-private-heal')||section;heal.append(row,desc);
            }
            if(!section.querySelector('#nx-heal-timing')){
                const timing=document.createElement('div');timing.id='nx-heal-timing';timing.style.cssText='font:11px/1.5 system-ui;color:#aab8bf;white-space:pre-line;padding:5px 3px;';
                (section.querySelector('#nx-private-heal')||section).append(timing);creatorTimingUI();
            }
            if(!section.querySelector('#nx-food-hold-ms')){
                const row=document.createElement('label');row.className='aio-row';
                row.style.cssText='flex-wrap:wrap;';
                const title=document.createElement('span');title.textContent='Food hold duration';
                const control=document.createElement('span');control.style.cssText='display:flex;align-items:center;gap:8px;flex:1;justify-content:flex-end;min-width:135px;';
                const slider=document.createElement('input');slider.type='range';slider.id='nx-food-hold-ms';slider.min='1';slider.max='200';slider.step='1';slider.value=String(creatorFoodHoldMs());
                slider.setAttribute('aria-label','Food hold duration in milliseconds');slider.style.cssText='width:120px;max-width:100%;accent-color:#92b5c7;cursor:pointer;';
                const output=document.createElement('output');output.htmlFor=slider.id;output.style.cssText='min-width:46px;text-align:right;font-variant-numeric:tabular-nums;';
                const update=()=>{output.textContent=creatorFoodHoldMs()+' ms';};
                slider.addEventListener('input',()=>{cfg.creatorFoodHoldMs=creatorFoodHoldMs(slider.value);update();save();});
                update();control.append(slider,output);row.append(title,control);
                const heal=section.querySelector('#nx-private-heal');
                (heal||section).append(row);
            }
            return true;
        }catch{secretModuleSetStatus('Private module UI error');return false;}
    }
    const SECRET_RELEASE_ROOT='https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/';
    const SECRET_INITIAL_RELEASE={revision:1,version:'1.0.8',commit:'c2715b745425b750f39f9dc20630afb9c3c84d25'};
    function secretReleaseValid(r){
        return !!r&&Number.isSafeInteger(r.revision)&&r.revision>=1&&typeof r.version==='string'&&/^\d+\.\d+\.\d+$/.test(r.version)&&typeof r.commit==='string'&&/^[a-f0-9]{40}$/.test(r.commit);
    }
    function secretApplyStaged(){
        const next=secretModuleStaged;
        if(!secretAuthorized||!next||next.revision<=secretModuleRevision)return false;
        if(creatorPending)return false;
        if(secretModule&&alive&&(secretModuleQuietSince===null||performance.now()-secretModuleQuietSince<2000||performance.now()-lastPlayerTick>1000))return false;
        const old=secretModule,section=document.querySelector('#aio-options [data-aio-group="Secret"]');
        const detach=()=>{if(section)for(const id of ['nx-private-heal','nx-heal-mode','nx-heal-timing','nx-food-hold-ms'])section.querySelector('#'+id)?.remove();};
        secretModule=next.module;
        if(section){
            detach();
            if(!secretMountModule(section)){
                detach();secretModule=old;secretModuleStaged=null;
                if(old)secretMountModule(section);
                secretModuleSetStatus('Update UI failed; '+(old?'previous module retained':'retry update'));return false;
            }
        }
        secretModuleRevision=next.revision;secretModuleVersion=next.version;secretModuleStaged=null;
        secretModuleSetStatus('Private module '+next.version+' loaded (release '+next.revision+')');return true;
    }
    async function secretLoadModule(force=false){
        if(!secretAuthorized||secretModuleAttempt)return;
        if(secretModuleStaged){secretApplyStaged();if(secretModuleStaged)return;}
        const token=secretToken();if(!token)return;
        const attempt={};secretModuleAttempt=attempt;
        const current=()=>secretAuthorized&&secretModuleAttempt===attempt&&secretToken()===token;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
        const opts={cache:'no-store',credentials:'omit',signal:controller.signal};
        if(!secretModule||force)secretModuleSetStatus('Checking private module…');
        try{
            let release;
            try{
                const manifest=await fetch(SECRET_RELEASE_ROOT+'main/relay/creator-release.json?t='+Date.now(),opts);
                if(!manifest.ok)throw Error('Release unavailable');
                release=await manifest.json();
                if(!secretReleaseValid(release))throw Error('Invalid release');
            }catch(e){if(secretModule||controller.signal.aborted)throw e;release=SECRET_INITIAL_RELEASE;}
            if(!current())return;
            if(secretModule&&release.revision<=secretModuleRevision){
                if(force)secretModuleSetStatus('Private module '+secretModuleVersion+' is up to date (release '+secretModuleRevision+')');return;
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
            const module=new Function(source)();
            if(!module||typeof module.mount!=='function'||typeof module.tick!=='function'||(module.runtime!=null&&(typeof module.runtime!=='object'||module.runtime.api!==1)))throw Error('Invalid module interface');
            secretModuleStaged={module,revision:release.revision,version:b.version};
            if(!secretApplyStaged()&&secretModuleStaged)secretModuleSetStatus('Update '+b.version+' ready; waiting for a safe moment');
        }catch(e){if(current())secretModuleSetStatus((secretModule?'Previous module retained: ':'Private module unavailable: ')+(e?.message||'unknown error'));}
        finally{clearTimeout(timer);if(secretModuleAttempt===attempt)secretModuleAttempt=null;}
    }
    function secretSetAuthorized(value){
        if(!value){if(millJob)cancelMill();if(creatorPending&&!creatorPending.manual)creatorCancelFood(true);secretModule=null;secretModuleAttempt=null;secretModuleStaged=null;secretModuleRevision=0;secretModuleVersion='';secretModuleStatus='Waiting for private module';}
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



    // Global HUD defaults: closed visual-only schema, identical client/relay.
    const nxHudBoolKeys=['homeTheme','gameTheme','cleanMenu','topNavigation','showLogo','showExtras','hatShopTransparent','showPlayerArrow','gamepadButtonHud'];
    const nxHudSkidBool=['hud','perfHud','shadows','blur','arrows','itemCounter','markers','spinSpikes','bubbles','nightMode','snow','rainDrizzle','rainRain','rainDownpour','rainStorm','rainFoggy','rainSound'];
    const nxHudSkidColors=['arrowEnemy','arrowAlly','counterNormal','counterFull','markerMine','markerAlly','markerEnemy','bubbleColor','snowColor'];
    const nxHudSkidNumbers={arrowSize:[4,40],markerSize:[2,40],spinSpeed:[0,30],bubbleSize:[.4,2.5],bubbleSpeed:[0,3],nightDarkness:[0,90],rainVolume:[0,100]};

    const nxGlobalBool=['rememberUpgrades','serverLock','liveServers','preferFrankfurt','autoBuyHats','autoPowerMill','pauseForPlayers','nexusPeerSuggested','nexusBackgroundSuggested'];
    const nxGlobalEnums={preferredServerMode:['sandbox','classic','event'],preferredServerRegion:['EU','USA','AS','any'],hatSkinSource:['all','ai','players'],creatorHealMode:['adaptive','frequency']};
    const nxGlobalKeys=['menuKey','settingsKey','millKey'];
    const nxGlobalPadBool=['enabled','buttonHud','custom','localAimSync','moveY','aimY'];
    const nxGlobalPadActions=['primary','secondary','heal','build','spike','trap','hold1','hold2','mill','attack','settings','menu','shop','auto','up','down','left','right'];
    const nxGlobalSkinId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(v)&&!/^u-[a-f0-9]{32}$/.test(v);
    function nxGlobalClean(raw){
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
        const out={};
        for(const k of nxGlobalBool)if(typeof raw[k]==='boolean')out[k]=raw[k];
        for(const [k,values] of Object.entries(nxGlobalEnums))if(values.includes(raw[k]))out[k]=raw[k];
        for(const k of nxGlobalKeys)if(typeof raw[k]==='string'&&/^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Arrow(?:Up|Down|Left|Right)|(?:Shift|Control|Alt|Meta)(?:Left|Right)|Escape|Space|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|BracketLeft|BracketRight|Backquote|Minus|Equal|Semicolon|Quote|Comma|Period|Slash|Backslash|CapsLock|Numpad[A-Za-z0-9]{1,12})$/.test(raw[k]))out[k]=raw[k];
        if(Number.isInteger(raw.creatorFoodHoldMs)&&raw.creatorFoodHoldMs>=1&&raw.creatorFoodHoldMs<=200)out.creatorFoodHoldMs=raw.creatorFoodHoldMs;
        if(nxGlobalSkinId(raw.winterHatSkin))out.winterHatSkin=raw.winterHatSkin;
        if(raw.hatSkins&&typeof raw.hatSkins==='object'&&!Array.isArray(raw.hatSkins)){
            out.hatSkins={};for(let id=1;id<=11;id++)if(nxGlobalSkinId(raw.hatSkins[id]))out.hatSkins[id]=raw.hatSkins[id];
        }
        if(Array.isArray(raw.hatSkinFavorites))out.hatSkinFavorites=[...new Set(raw.hatSkinFavorites.filter(x=>typeof x==='string'&&/^(?:[1-9]|10|11|14):[a-z0-9][a-z0-9-]{0,47}$/.test(x)&&!/:u-[a-f0-9]{32}$/.test(x)))].slice(0,512);
        if(raw.collapsed&&typeof raw.collapsed==='object'&&!Array.isArray(raw.collapsed)){
            out.collapsed={};for(const k of ['Automation','Game HUD','Hat skins','Custom keybinds','Gamepad','Skid','Graphics','Texture Packs','Keybinds','Audio','Sound','Controls','General','Gameplay','Interface','Language'])if(typeof raw.collapsed[k]==='boolean')out.collapsed[k]=raw.collapsed[k];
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
        const preferences={...cfg,nxGamepad:nxPadConfig(),creatorHealMode:creatorHealMode(),creatorFoodHoldMs:creatorFoodHoldMs(),
            nexusPeerSuggested:publish?!!cfg.nexusPeers:!!(cfg.nexusPeerSuggested??cfg.nexusPeers),
            nexusBackgroundSuggested:publish?!!cfg.nexusBackground:!!(cfg.nexusBackgroundSuggested??cfg.nexusBackground)};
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
                if(['nxGamepad','hatSkins','collapsed'].includes(k)){
                    const sub={...(cur[k]||{})};
                    for(const [key,val] of Object.entries(v))if(force||(!own(original[k],key)&&same(sub[key],before[k]?.[key])))sub[key]=val;
                    selected[k]=sub;
                }else if(force||(!own(original,k)&&same(cur[k],before[k])))selected[k]=v;
            }
            result.preferences=selected;
        }
        return result;
    }
    function nxHudApply(next,force=false){
        const current=nxHudSnapshot(),p=next.preferences,oldLock=cfg.serverLock;
        const changed=(k)=>force||JSON.stringify(p?.[k])!==JSON.stringify(current?.preferences?.[k]);
        for(const k of nxHudBoolKeys)if(k!=='gamepadButtonHud')cfg[k]=next[k];
        if(nxPadConfig().buttonHud!==next.gamepadButtonHud)cfg.nxGamepad={...nxPadConfig(),buttonHud:next.gamepadButtonHud};
        Object.assign(nxSkidLmao,next.skid);
        if(p){
            for(const k of [...nxGlobalBool,...Object.keys(nxGlobalEnums),...nxGlobalKeys,'creatorFoodHoldMs'])
                if(Object.prototype.hasOwnProperty.call(p,k)&&changed(k))cfg[k]=p[k];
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
    async function nxHudFetch(requireV2=false){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
        try{
            const r=await fetch(new URL('../hud-defaults',SECRET_ENDPOINT),{credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!r.ok)throw Error('Global defaults unavailable ('+r.status+')');
            const data=await r.json();if(requireV2&&data.schema!==2)throw Error('Update the Cloudflare Worker first.');if(data.defaults===null)return null;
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
            const next=nxHudChoose(current,remote,stored,baseline);
            if(JSON.stringify(next)!==JSON.stringify(current))nxHudApply(next);
        }catch{/* Offline or older Worker: keep local settings. */}
        finally{nxGlobalDefaultsPending=false;}
    }
    function nxHudCard(admin=false){
        const card=document.createElement('div');card.className='aio-appearance-card';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='Global settings';
        const note=document.createElement('p');note.textContent=admin?'Publish all NEXUS preferences as defaults. Personal sharing permission and private data stay private.':'Use the creator’s global settings. Your NEXUS preferences will be replaced; sharing permission stays unchanged.';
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
                    nxHudApply(remote,true);setText(status,'Global settings applied.');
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
    let nxNoticeBusy=false,nxNoticeNext=0,nxNoticePending=null;
    function nxNoticeLink(version){return nxUpdateRaw+'?v='+encodeURIComponent(version);}
    function nxNoticeShouldShow(version,current,dismissed){
        return nxNoticeVersion(version)&&nxVersionCompare(version,current)>0&&(!nxNoticeVersion(dismissed)||nxVersionCompare(version,dismissed)>0);
    }
    async function nxNoticeFetch(url,timeout=6000){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
        try{
            const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:controller.signal});
            if(!r.ok)throw Error('Request failed ('+r.status+')');
            return await r.text();
        }finally{clearTimeout(timer);}
    }
    function nxNoticeRender(){
        if(!document.body||document.hidden||alive||!visible(get('homepage'))||document.querySelector('dialog[open]'))return;
        if(!nxNoticePending||!nxNoticeShouldShow(nxNoticePending,NX_VERSION,cfg.dismissedUpdateVersion))return;
        if(get('nx-update-notice'))return;
        const version=nxNoticePending,box=document.createElement('aside');box.id='nx-update-notice';box.setAttribute('role','status');
        box.style.cssText='position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483640;width:min(420px,calc(100vw - 28px));box-sizing:border-box;padding:14px;background:#1f303d;color:#eef4f7;border:1px solid #658091;border-radius:12px;box-shadow:0 6px 24px #0005;font:14px/1.5 system-ui,sans-serif;text-align:left';
        const title=document.createElement('strong');title.textContent='NEXUS update available';
        const text=document.createElement('p');text.textContent='Version '+version+' is ready. Update before your next match.';
        const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
        const link=document.createElement('a');link.textContent='Update NEXUS';link.href=nxNoticeLink(version);link.target='_blank';link.rel='noopener noreferrer';
        const later=document.createElement('button');later.type='button';later.textContent='Later';
        for(const el of [link,later])el.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 12px;border:1px solid #658091;border-radius:7px;background:#2c4354;color:#eef4f7;font:600 14px system-ui;text-decoration:none;cursor:pointer';
        later.onclick=()=>{cfg.dismissedUpdateVersion=version;save();box.remove();};
        for(const type of ['pointerdown','pointerup','mousedown','mouseup','click'])box.addEventListener(type,e=>e.stopPropagation());
        actions.append(link,later);box.append(title,text,actions);document.body.append(box);
    }
    async function nxNoticePoll(){
        if(document.hidden)return;
        const box=get('nx-update-notice');if(box&&(alive||!visible(get('homepage'))))box.remove();
        nxNoticeRender();
        if(nxNoticeBusy||Date.now()<nxNoticeNext)return;
        nxNoticeBusy=true;nxNoticeNext=Date.now()+120000+Math.floor(Math.random()*15000);
        try{
            const data=JSON.parse(await nxNoticeFetch(new URL('../update-notice',SECRET_ENDPOINT)));
            nxNoticePending=nxNoticeVersion(data.version)?data.version:null;
            const old=get('nx-update-notice');
            if(old)old.remove();
            nxNoticeRender();
        }catch{/* Old Worker or offline: notifications are optional. */}
        finally{nxNoticeBusy=false;}
    }
    function nxNoticeCard(){
        const card=document.createElement('div');card.className='aio-appearance-card';
        const title=document.createElement('div');title.className='aio-appearance-title';title.textContent='Update notification';
        const note=document.createElement('p');note.textContent='Notify users running an older NEXUS version. The notice appears in their main menu.';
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
        const groups=[...content.children].filter(el=>el!==top && el!==nav && el.id!=='aio-options');
        const tabs=new Map([['automation','Automation'],['appearance','Game HUD'],['hats','Hat skins'],['binds','Keybinds'],['gamepad','Gamepad'],['skid','Skid']]);
        for (const group of groups) {
            const name=group.dataset.aioGroup;
            group.dataset.slateTab=name?'native:'+name:'native:other';
            tabs.set(group.dataset.slateTab,name?(labels[name]||name):'Game');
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
                    const retry=document.createElement('button');retry.type='button';retry.className='aio-bind';retry.textContent='Update Auto Heal';retry.addEventListener('click',()=>void secretLoadModule(true));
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
            root.classList.toggle('aio-slate-hidden',!['automation','appearance','hats','binds','gamepad','skid','secret'].includes(cfg.slateTab));
            const groupName={automation:'Automation',appearance:'Game HUD',hats:'Hat skins',binds:'Custom keybinds',gamepad:'Gamepad',skid:'Skid',secret:'Secret'}[cfg.slateTab];
            for (const group of root.children) group.classList.toggle('aio-slate-hidden',group.dataset.aioGroup!==groupName);
        }
        for (const b of nav.children) {
            const active=b.dataset.slateTarget===cfg.slateTab;
            b.classList.toggle('aio-active',active); b.setAttribute('aria-pressed',String(active));
        }
    }
    function setup() {
        const panel=get('pop-settings'); if (!panel) return;
        const content=panel.querySelector('.pop-settings-content') || panel;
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
            #pop-settings .aio-skin-tabs{display:flex;gap:6px;border-bottom:1px solid #47545d;margin-bottom:10px;padding-bottom:7px}
            #pop-settings .aio-skin-tab{font:600 12px/1.3 system-ui;background:#40545c;color:#e8eef0;border:1px solid #92b5c7;border-radius:6px;padding:6px 12px;cursor:pointer;text-shadow:none}
            #pop-settings .aio-skin-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:10px 0;max-height:min(320px,40vh);overflow-y:auto;overflow-x:hidden;padding:3px;scrollbar-color:#92b5c7 #303c44;align-content:start}
            #pop-settings .aio-skin-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:100px;padding:7px 3px;background:#303c44;border:1px solid #47545d;border-radius:8px;cursor:pointer;color:#e8eef0;font:600 11px/1.3 system-ui;text-align:center;text-shadow:none}
            #pop-settings .aio-skin-tile{position:relative;min-width:0;display:flex}
            #pop-settings .aio-community-store[hidden],#pop-settings .aio-community-editor[hidden],#pop-settings #aio-hat-skins [hidden]{display:none!important}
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
            const automation=document.createElement('section');
            automation.innerHTML='<label class="aio-row">Player direction arrows <input id="aio-player-arrow-toggle" type="checkbox"></label><label class="aio-row">Server switching lock <input id="aio-server-lock" type="checkbox"></label><label class="aio-row">Live server list <input id="aio-live-servers-toggle" type="checkbox"></label><div class="aio-appearance-card"><div class="aio-appearance-title">Startup server</div><label class="aio-row">Auto-select busiest server <input id="aio-prefer-frankfurt" type="checkbox"></label><label class="aio-row" style="flex-wrap:wrap">Game mode <select class="aio-bind" id="aio-preferred-mode" style="min-height:44px;max-width:100%;background:#293e4d;color:#e3e9ec"><option value="sandbox">Sandbox</option><option value="classic">Classic</option><option value="event">Event</option></select></label><label class="aio-row" style="flex-wrap:wrap">Region <select class="aio-bind" id="aio-preferred-region" style="min-height:44px;max-width:100%;background:#293e4d;color:#e3e9ec"><option value="EU">Europe (EU)</option><option value="USA">USA</option><option value="AS">Asia</option><option value="any">Any region</option></select></label><p style="font:12px/1.4 system-ui;color:#aab8bf;margin:5px 0 9px">Applies on next page load. Manual choices and PLAY take priority.</p></div>';
            root.append(automation); collapseGroup(automation,'Automation');
            automation.querySelector('#aio-player-arrow-toggle').addEventListener('change',e=>{cfg.showPlayerArrow=e.target.checked;save();renderPlayerArrow();syncUI();});
            automation.querySelector('#aio-prefer-frankfurt').addEventListener('change',e=>{cfg.preferFrankfurt=e.target.checked;preferredManual=true;save();syncUI();});
            for(const [id,key,allowed] of [['aio-preferred-mode','preferredServerMode',['sandbox','classic','event']],['aio-preferred-region','preferredServerRegion',['EU','USA','AS','any']]])automation.querySelector('#'+id).addEventListener('change',e=>{if(!allowed.includes(e.target.value))return;cfg[key]=e.target.value;preferredManual=true;save();syncUI();});
            automation.querySelector('#aio-live-servers-toggle').addEventListener('change',e=>{cfg.liveServers=e.target.checked;save();renderServerList();refreshServerDirectory();syncUI();});
            automation.querySelector('#aio-server-lock').addEventListener('change',e=>{setServerLock(e.target.checked);});
            const autoHats=document.createElement('div');autoHats.className='aio-appearance-card';
            autoHats.innerHTML='<div class="aio-appearance-title">Hat purchases</div><div class="aio-appearance-desc">Sandbox only. Buy missing hats automatically, retry unconfirmed purchases with backoff and check ownership after reconnecting. Purchases reduce your score.</div><label class="aio-row">Auto buy all hats (Sandbox) <input id="aio-auto-hat-buy" type="checkbox"></label><div id="aio-auto-hat-status" style="font:11px system-ui;color:#92b5c7">Disabled</div>';
            automation.append(autoHats);
            autoHats.querySelector('#aio-auto-hat-buy').checked=!!cfg.autoBuyHats;
            autoHats.querySelector('#aio-auto-hat-buy').addEventListener('change',e=>{cfg.autoBuyHats=e.target.checked;if(cfg.autoBuyHats)retryMissingHats();save();queueMicrotask(autoBuyHatTick);});
            const peers=document.createElement('div');peers.className='aio-appearance-card';
            peers.innerHTML='<div class="aio-appearance-title">NEXUS peers</div><div class="aio-appearance-desc">See other NEXUS players on your server and share your position and hat skin with them.</div><label class="aio-row">Share position and show yellow arrows <input type="checkbox" id="aio-nexus-peers"></label><label class="aio-row">Share while tab is in background <input type="checkbox" id="aio-peer-background"></label><div id="aio-peer-status" style="font:11px system-ui;color:#92b5c7">Disabled</div><div id="aio-peer-detail" style="font:10px/1.5 system-ui;color:#aab8bf;overflow-wrap:anywhere"></div>';
            automation.append(peers);

            peers.querySelector('#aio-nexus-peers').addEventListener('change',e=>{cfg.nexusPeers=e.target.checked;cfg.nexusPublicConsent=e.target.checked;cfg.nexusDefaultOffered=true;save();disconnectPeers();if(e.target.checked)directoryNext=0;peerTick();syncUI();});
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
            root.append(createHatSkinSection());
            const binds=document.createElement('section'); root.append(binds);
            for (const [field,label] of Object.entries(bindings)) {
                const row=document.createElement('div'); row.className='aio-row'; row.append(document.createTextNode(label));
                const btn=document.createElement('button');btn.type='button';btn.className='aio-bind';btn.dataset.aioBind=field;
                btn.addEventListener('click',()=>{capture=field;stop();syncUI();});row.append(btn);binds.append(row);
            }
            collapseGroup(binds,'Custom keybinds'); root.append(nxPadPanel(),nxSkidPanel()); content.append(root); nxCompactSettings(root);syncUI();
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
                nxHelpToast.textContent=description;nxHelpToast.hidden=false;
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
    "OK turns on yellow arrows and shares your game position and hat skin in the server’s public room, even in the background. Turn off anytime in Automation."
  ],
  "pt": [
    "Português",
    "Idioma",
    "Jogue junto",
    "OK ativa as setas amarelas e compartilha sua posição no jogo e skin do chapéu na sala pública do servidor, mesmo em segundo plano. Desative em Automation."
  ],
  "de": [
    "Deutsch",
    "Sprache",
    "Zusammen spielen",
    "OK aktiviert gelbe Pfeile und teilt deine Spielposition und deinen Hut-Skin im öffentlichen Serverraum, auch im Hintergrund. Unter Automation deaktivierbar."
  ],
  "es": [
    "Español",
    "Idioma",
    "Juega en equipo",
    "OK activa las flechas amarillas y comparte tu posición en el juego y el aspecto de tu sombrero en la sala pública del servidor, incluso en segundo plano. Desactívalo en Automation."
  ],
  "fr": [
    "Français",
    "Langue",
    "Jouez ensemble",
    "OK active les flèches jaunes et partage votre position en jeu et le skin de votre chapeau dans le salon public du serveur, même en arrière-plan. Désactivez dans Automation."
  ],
  "ru": [
    "Русский",
    "Язык",
    "Играйте вместе",
    "OK включает жёлтые стрелки и обмен позицией в игре и скином шляпы в публичной комнате сервера, даже в фоне. Отключить можно в Automation."
  ],
  "tr": [
    "Türkçe",
    "Dil",
    "Birlikte oyna",
    "OK sarı okları açar ve oyun konumunu, şapka görünümünü sunucunun herkese açık odasında arka planda da paylaşır. Automation bölümünden kapatabilirsin."
  ],
  "pl": [
    "Polski",
    "Język",
    "Graj razem",
    "OK włącza żółte strzałki i udostępnia pozycję w grze oraz skórkę kapelusza w publicznym pokoju serwera, także w tle. Wyłącz w Automation."
  ],
  "it": [
    "Italiano",
    "Lingua",
    "Gioca insieme",
    "OK attiva le frecce gialle e condivide la posizione in gioco e la skin del cappello nella stanza pubblica del server, anche in background. Disattiva in Automation."
  ],
  "uk": [
    "Українська",
    "Мова",
    "Грайте разом",
    "OK вмикає жовті стрілки та обмін позицією в грі й скіном капелюха в публічній кімнаті сервера, навіть у фоні. Вимкнути можна в Automation."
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
        select.value=nxPeerWelcomeLanguage(cfg.nexusWelcomeLanguage,navigator.languages||[navigator.language]);
        const paint=()=>{const lang=nxPeerWelcomeLanguage(select.value,[]),t=nxPeerWelcomeLanguages[lang];d.lang=lang;[langText.textContent,title.textContent,body.textContent]=t.slice(1);};
        select.addEventListener('change',paint);paint();
        let finished=false;
        const finish=accepted=>{
            if(finished)return;finished=true;
            if(!cfg.nexusDefaultOffered)Object.assign(cfg,nxPeerWelcomeChoice(select.value,accepted));
            else cfg.nexusWelcomeLanguage=nxPeerWelcomeLanguage(select.value,[]);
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
        setup();
        const panel=get('pop-settings');
        if (panel) new MutationObserver(setup).observe(panel,{childList:true,subtree:true});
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
    html.nx-mobile #pop-settings .aio-skin-tile>.aio-skin-card {padding-top:48px!important;}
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
            return nxPadName(id)+' · '+action;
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
    window.addEventListener('load',nxNoticePoll,{once:true});
    // Refresh only the visual overlay between packets; placement remains tick-driven.
    setInterval(()=>{upgradeRespawnTick();upgradeReplay();if(millJob&&!canMill())cancelMill(!manualSelection);if(!document.hidden){updateHudVisibility();upgradeHudTick();renderPlayerArrow();setupHomeTheme();syncServerLock();}},100);
    setInterval(()=>{if(!document.hidden){applyPreferredServer();renderServerList();refreshServerDirectory();setupHatShop();}},500);
    setInterval(peerTick,200);
    setInterval(secretValidate,300000);
    setInterval(()=>{if(secretAuthorized)void secretLoadModule();},30000);
    setInterval(()=>{if(secretModuleStaged)secretApplyStaged();},500);
    setInterval(creatorTimingUI,500);
    if(document.readyState==='complete')secretValidate();else window.addEventListener('load',secretValidate,{once:true});
    setInterval(autoBuyHatTick,100);
    if(document.readyState==='complete') initialize(); else window.addEventListener('load',initialize,{once:true});
})();