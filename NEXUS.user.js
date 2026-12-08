// ==UserScript==
// @name         Sploop.io All-in-One
// @namespace    sploop.local.aio
// @version      3.9.53
// @description  Menu in-game, collapsible settings, saved keybinds and Auto PowerMill
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/NEXUS.meta.js
// @downloadURL  https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/NEXUS.user.js
// @run-at       document-start
// ==/UserScript==
(() => {
    'use strict';
    const KEY = 'SploopAIO.v3';
    const POWERMILL = 19, SPREAD = 80 * Math.PI / 180;
    const get = id => document.getElementById(id);
    function read(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
    const stored = read(KEY);
    const cfg = {
        rememberUpgrades:false, upgradeProfiles:{}, autoPowerMill: false, pauseForPlayers: true, showPlayerArrow: true, serverLock: true, homeTheme: true, gameTheme: true, hatShopTransparent: false, autoBuyHats: false, winterHatSkin: 'original', winterHatForOthers: false, cleanMenu: true, topNavigation: true, nexusPeers:true, nexusRelay:'', nexusPublicConsent:false, nexusBackground:true, nexusDefaultOffered:false, showLogo: false, showExtras: false, liveServers: true, preferFrankfurt: true, slateTab: 'automation', menuKey: 'KeyP', millKey: 'KeyM', settingsKey: 'Escape',
        ...stored, collapsed: stored.collapsed || {},
        native: stored.native || read('SploopSavedSettings')
    };
    // Default both switches on after the first explicit sharing decision.
    // Existing choices, including an explicit opt-out, take precedence.
    if(Object.prototype.hasOwnProperty.call(stored,'nexusPeers'))cfg.nexusDefaultOffered=true;
    if(cfg.nexusPublicConsent!==true)cfg.nexusPeers=false;
    delete cfg.nexusRoom;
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
    const switchStats={cleanSwitchNotices:0,lastClose:null};
    function isGameSocket(socket){
        try{const u=new URL(socket.url);return u.protocol==='wss:'&&(u.hostname==='sploop.io'||u.hostname.endsWith('.sploop.io'));}catch{return false;}
    }
    function noteServerSwitch(){switchIntentUntil=performance.now()+2000;}
    function trackSwitchSocket(socket){
        if(!isGameSocket(socket)||switchSockets.has(socket))return;
        switchSockets.add(socket);
        socket.addEventListener('close',event=>{
            const marked=switchClose.get(socket);switchClose.delete(socket);
            const expected=!!marked&&performance.now()-marked.at<=10000&&event.wasClean===true&&event.code===1000&&!event.reason;
            switchStats.lastClose={code:event.code,clean:event.wasClean===true,intentional:expected};
            if(expected)switchNotices.add(event);
        });
        socket.addEventListener('error',()=>switchClose.delete(socket));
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
        return originalAlert.apply(window,arguments);
    };
    const bound = new WeakSet();
    const bytes = data => data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer,data.byteOffset,data.byteLength) : null;
    function send(...data) { if (ws?.readyState === 1) originalSend.call(ws, new Uint8Array(data)); }

    // Opt-in server-wide in-game coordinate sharing. No player keys, nicknames
    // or credentials are sent. Participants must use the same relay.
    let ownPosition=null, peerSocket=null, peerKey='', peerEpoch=0, peerConnectPending=false;
    let peerRetryAt=0, peerLastSent=0, peerStatus='Disabled';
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
        const swallow=e=>{e.preventDefault();e.stopImmediatePropagation();};
        el.addEventListener('pointerdown',e=>{
            if(e.button!==0||peerHatDrag)return;
            swallow(e);
            const r=el.getBoundingClientRect();
            peerHatDrag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false};
            try{el.setPointerCapture(e.pointerId);}catch{}
            el.style.cursor='grabbing';
        });
        el.addEventListener('pointermove',e=>{
            if(peerHatDrag?.id!==e.pointerId)return;
            swallow(e);
            const r=el.getBoundingClientRect(),p=peerHatClamp(e.clientX-peerHatDrag.dx,e.clientY-peerHatDrag.dy,r.width,r.height,window.innerWidth,window.innerHeight);
            cfg.peerHatPosition=p;peerHatDrag.moved=true;
            el.style.left=p.x+'px';el.style.top=p.y+'px';
        });
        for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>{
            if(peerHatDrag?.id!==e.pointerId)return;
            swallow(e);finishPeerHatDrag();
        });
        for(const event of ['mousedown','mouseup','click','contextmenu'])el.addEventListener(event,swallow);
        el.addEventListener('dblclick',e=>{swallow(e);finishPeerHatDrag();delete cfg.peerHatPosition;save();positionPeerHatList();});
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
        if(id===14)return 'Winter Hat';
        if(id>=1&&id<=11)return HAT_BUY_CATALOG[id-1][0];
        // Resolve seasonal IDs from the native shop artwork, never the chosen skin.
        const items=get('hat_menu_content')?.querySelectorAll('.menu-item')||[];
        for(const item of items){
            const name=item.querySelector('.header')?.textContent.trim();
            if(!HAT_BUY_CATALOG.some(([n])=>n===name))continue;
            for(const image of item.querySelectorAll('img')){
                const match=(image.getAttribute('src')||'').match(/(?:^|\/)hat_(\d+)\.(?:webp|png)(?:[?#].*)?$/i);
                if(match&&Number(match[1])===id)return name;
            }
        }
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
        if(!rows.length){clearPeerHatList();return;}
        if(!peerHatList?.isConnected){
            peerHatList=document.createElement('div');peerHatList.id='aio-peer-hat-list';
            peerHatList.style.cssText='position:fixed;left:6px;top:30px;z-index:10001;pointer-events:auto;cursor:grab;touch-action:none;user-select:none;color:#fff;font:700 13px/1.45 system-ui,Arial,sans-serif;text-shadow:0 1px 2px #17242c,1px 0 #17242c,-1px 0 #17242c;white-space:pre-line;max-width:45vw;overflow:hidden;text-overflow:ellipsis;';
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
        const s=peerSocket;peerSocket=null;peerKey='';peerLastSent=0;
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
            if(Number.isInteger(m.count)&&m.count>=1&&m.count<=64&&Number.isInteger(m.accepted)&&m.accepted>=0){peerRoomCount=m.count;peerAccepted=m.accepted;peerLastAck=now;}
            return;
        }
        if(typeof m.id!=='string'||!/^[a-f0-9-]{36}$/i.test(m.id))return;
        if(m.t==='leave'){nexusPeers.delete(m.id);return;}
        if(m.t!=='position'||!validPeerPosition(m.x,m.y))return;
        if(nexusPeers.size>=64&&!nexusPeers.has(m.id))return;
        nexusPeers.set(m.id,{x:m.x,y:m.y,at:now,gameId:validGamePlayerId(m.gameId)?m.gameId:null,hatSkin:validWinterSkin(m.hatSkin)?m.hatSkin:'original'});peerReceived++;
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
            peerSocket=s;peerStatus='Connecting…';
            s.addEventListener('open',()=>{if(peerSocket===s){peerStatus='Connected';peerLastSent=-Infinity;publishPeerPosition(performance.now());}});
            s.addEventListener('message',e=>{if(peerSocket===s&&peerConfig()){acceptPeerMessage(e.data,performance.now());if(!document.hidden){renderNexusArrows(performance.now());renderPlayerArrow();}}});
            s.addEventListener('close',()=>{if(peerSocket===s){peerSocket=null;nexusPeers.clear();clearPeerArrows();peerRetryAt=performance.now()+5000;peerStatus='Disconnected · retrying';}});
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
        try{originalSend.call(peerSocket,JSON.stringify({t:'position',x:ownPosition.x,y:ownPosition.y,...(validGamePlayerId(myId)?{gameId:myId}:{}),hatSkin:selectedWinterSkin().id}));peerLastSent=now;peerSent++;}catch{}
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
        setText(get('aio-peer-status'),peerStatus+(peerSocket?.readyState===1?' · '+nexusPeers.size+' peers'+(!publishedRelay?' (saved relay)':''):''));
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
        secretModuleQuietSince=null;
        upgradeReset();
        creatorCancelFood(false);creatorLife++;creatorFood=null;creatorUsedSnapshot=-1;creatorMode=null;creatorFoodResult='idle';creatorFoodSerial=0;creatorFoodResultAt=0;creatorFoodServer=null;creatorFoodServerAt=0;creatorClown=false;creatorLastEatAt=-Infinity;creatorTimingLast=null;
        ownPosition=null;disconnectPeers();resetWinterTracking();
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
        socket.addEventListener('message', e => {
            if (typeof e.data === 'string') {
                let m; try { m = JSON.parse(e.data); } catch { return; }
                if (!Array.isArray(m)) return;
                rememberPeerPlayerNames(socket,m);
                if (m[0] === 35 && Array.isArray(m[4])) {
                    ws = socket; resetLife(); alive = true; preferredDone=true; myId = Number(m[1]);creatorMode=currentMode();
                    serverPlayPendingUntil=0;if(serverListPanel)serverListPanel.hidden=true;
                    upgradeMode=currentMode();startHatSession(socket,upgradeMode);
                    if(cfg.autoBuyHats)queueMicrotask(autoBuyHatTick);
                    inventory = m[4].slice(); power = inventory.includes(POWERMILL); opened = false; syncUI();
                } else if (socket === ws && m[0] === 14) {
                    upgradeReceive(m[1]);
                } else if (socket === ws && m[0] === 19) {
                    const mode=upgradeMode,server=get('server-select')?.value,wasAlive=alive;
                    resetLife(); opened = false; serverPlayPendingUntil=0;syncUI();
                    if(wasAlive)upgradeQueueRespawn(socket,mode,server);
                }
                return;
            }
            const receiveBytes=p=>{if(!p)return;if(p[0]===5)observeHatStore(socket,p);if(socket===ws)handleBinary(p);};
            if (e.data instanceof Blob) {
                e.data.arrayBuffer().then(b=>receiveBytes(new Uint8Array(b))).catch(()=>{});
            } else receiveBytes(bytes(e.data));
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
        return { count: others.size, directions, item: own.item, hat:own.hat, angle: own.angle, x:own.x, y:own.y, health:own.health,clown:own.clown };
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
        const show = cfg.showPlayerArrow && alive && playerDirections.length &&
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
            lastPlayerTick=now; ownPosition=scan&&validPeerPosition(scan.x,scan.y)?{x:scan.x,y:scan.y}:null; heldItem=scan?.item ?? null; serverAim=scan ? [scan.angle,scan.angle] : null; snapshot++;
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
            if(p[0]===5&&p.length===2){const session=hatSessions.get(this);if(session)session.manualUntil=performance.now()+500;}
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
        return cfg.autoPowerMill && alive && power && !holdOneDown && !foodKeyDown && !isFoodItem(heldItem) && !automationBlocked() && !playersBlocked() &&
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
        }
    }
    function toggleMenu() {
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
    function toggleMill() { cfg.autoPowerMill = !cfg.autoPowerMill; save(); if (!cfg.autoPowerMill) cancelMill(); else {millFailures=0;retryAt=0;millLastTry=null;} syncUI(); if (cfg.autoPowerMill) autoMill(); }
    const bindings = { menuKey:'Main menu', settingsKey:'Settings', millKey:'Auto PowerMill' };
    const actions = { menuKey:toggleMenu, settingsKey:toggleSettings, millKey:toggleMill };
    function keyLabel(code) { return code.replace(/^Key/,'').replace(/^Digit/,''); }
    function consume(e) { e.preventDefault(); e.stopImmediatePropagation(); }



    // Public server directory: Sploop++ documents GET /servers, r = region code, d[1] = population.
    const SERVER_REFRESH=5000;
    let liveCounts=new Map(), liveUpdated=0, liveFailure=false, liveBusy=false, liveNext=0, liveFailures=0;
    let serverListSignature='', serverListPanel=null, serverPlayPendingUntil=0;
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
        return cfg.preferFrankfurt&&!preferredDone&&!preferredManual&&!alive&&!opened&&!document.hidden&&
            visible(get('homepage'))&&visible(select)&&!visible(get('pop-ui'))&&
            !!select?.selectedOptions?.[0]?.textContent?.trim();
    }
    function chooseFrankfurt(options,counts,current,useInitial=false){
        const eligible=options.filter(o=>!o.disabled&&o.value&&/^EU#\d+\b/i.test(optionInfo(o).name)&&/\bFrankfurt\b/i.test(optionInfo(o).name));
        const rows=eligible.map(o=>({option:o,count:useInitial?optionInfo(o).initial:populationFor(o,'sandbox',counts)}));
        // Require comparable counts for all Frankfurt options; no guessing.
        if(!rows.length||rows.some(r=>r.count===null))return null;
        rows.sort((a,b)=>b.count-a.count||Number(b.option.value===current)-Number(a.option.value===current)||regionId(a.option).localeCompare(regionId(b.option)));
        return rows[0].option;
    }
    function applyPreferredServer(){
        if(!preferredSafe())return;
        const now=Date.now(), select=get('server-select');
        if(!preferredStarted)preferredStarted=now;
        if(currentMode(select)!=='sandbox'){
            const mode=get('sandbox-mode');
            if(!mode||!visible(mode)||mode.disabled)return;
            if(preferredModeAt)return;
            preferredModeAt=now;
            preferredGesture=mode;
            try{noteServerSwitch();mode.click();}finally{preferredGesture=null;}
            return;
        }
        // Allow the native mode change to finish repopulating its options.
        if(preferredModeAt&&now-preferredModeAt<600)return;
        const options=[...select.options];
        const fresh=liveUpdated>0&&!liveFailure&&now-liveUpdated<15000;
        let target=fresh?chooseFrankfurt(options,liveCounts,select.value):null;
        if(!target&&now-preferredStarted>=12000)target=chooseFrankfurt(options,liveCounts,select.value,true);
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
    function renderServerList(){
        if(!serverListVisible()){
            if(serverListPanel)serverListPanel.hidden=true;
            return;
        }
        const select=get('server-select');
        if(!serverListPanel){
            const style=document.createElement('style');style.id='aio-live-server-style';
            style.textContent='#aio-live-servers{position:fixed;z-index:10000;width:252px;max-width:calc(100vw - 20px);padding:13px;background:#222c33;color:#e8eef0;border:1px solid #4c5a62;border-radius:12px;box-shadow:0 12px 30px #0003;font:13px/1.4 system-ui,Arial,sans-serif;box-sizing:border-box;text-align:left;text-shadow:none}#aio-live-servers[hidden]{display:none!important}#aio-live-servers header{display:flex;align-items:center;justify-content:space-between;font-weight:650;font-size:14px;padding:0 2px 8px}#aio-live-servers .aio-live-label{font-size:10px;font-weight:500;color:#aab8bf}#aio-live-servers .aio-server-rows{display:grid;gap:4px;overflow:auto;max-height:42vh}#aio-live-servers .aio-server-row{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;margin:0;padding:8px 9px;border:1px solid transparent;border-radius:6px;background:#35424a;color:#e8eef0;font:500 12px/1.35 system-ui,Arial,sans-serif;text-align:left;box-sizing:border-box;cursor:pointer;text-shadow:none;box-shadow:none}#aio-live-servers .aio-server-row[aria-current=true]{border-color:#92b5c7;background:#40545c}#aio-live-servers .aio-server-row:disabled{opacity:1;cursor:default}#aio-live-servers .aio-server-row:not(:disabled):hover{border-color:#92b5c7}#aio-live-servers .aio-server-count{color:#c6e0e8;font-variant-numeric:tabular-nums;font-weight:700;flex:none}#aio-live-servers footer{font:11px/1.4 system-ui,Arial,sans-serif;color:#aab8bf;margin-top:8px;display:flex;justify-content:space-between;gap:6px}';
            (document.head||document.documentElement).append(style);
            serverListPanel=document.createElement('section');serverListPanel.id='aio-live-servers';
            serverListPanel.setAttribute('aria-label','Server list');
            serverListPanel.innerHTML='<header><span>Servers</span><span class="aio-live-label">PLAYERS</span></header><div class="aio-server-rows"></div><footer><span class="aio-live-status"></span><span class="aio-live-lock"></span></footer>';
            document.body.append(serverListPanel);
            for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend'])serverListPanel.addEventListener(type,e=>e.stopPropagation());
        }
        serverListPanel.hidden=false;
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
                btn.disabled=cfg.serverLock||select.disabled;btn.setAttribute('aria-current',String(row.selected));
                const label=document.createElement('span');label.textContent=row.name;
                const count=document.createElement('span');count.className='aio-server-count';count.textContent=row.count===null?'—':String(row.count)+(row.live?'':'*');
                count.title=row.live?'Latest population from the server directory':'Original menu count; may be outdated';
                btn.append(label,count);
                btn.addEventListener('click',()=>{
                    const native=get('server-select');
                    if(cfg.serverLock||!native||native.disabled||!serverListVisible()||native.value===row.value||![...native.options].some(o=>o.value===row.value&&!o.disabled))return;
                    preferredManual=true;noteServerSwitch();
                    native.value=row.value;
                    native.dispatchEvent(new Event('change',{bubbles:true}));
                });
                list.append(btn);
            }
        }
        const unknown=rows.some(row=>!row.live);
        const status=liveFailure?(liveUpdated?'Stale data · retrying':'* Initial counts · retrying'):!liveUpdated?'Fetching…':unknown?'* Unmatched initial counts':'Refreshes every 5 s';
        setText(serverListPanel.querySelector('.aio-live-status'),status);
        setText(serverListPanel.querySelector('.aio-live-lock'),cfg.serverLock?'Locked':'');
        const card=get('game-middle-main')||select.closest('.aio-home-card')||select.parentElement;
        const rect=card.getBoundingClientRect(),width=serverListPanel.offsetWidth,height=serverListPanel.offsetHeight;
        let x=rect.right+14,y=rect.top;
        if(x+width>innerWidth-10){x=rect.left-width-14;if(x<10){x=rect.left+(rect.width-width)/2;y=rect.bottom+10;}}
        serverListPanel.style.left=Math.max(10,Math.min(x,innerWidth-width-10))+'px';
        serverListPanel.style.top=Math.max(10,Math.min(y,innerHeight-height-10))+'px';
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

    // Bundled vector artwork: 20 distinct silhouettes plus 5 material studies.
    // The catalog is cosmetic and never changes native equipment or packets.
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
    const NX_HAT_STYLES=[
        ['Royal Crown','M28 148 L18 60 L69 94 L100 24 L131 94 L182 60 L172 148 Q100 181 28 148Z'],
        ['Dragon Crest','M20 154 Q12 90 55 58 L37 15 Q83 22 100 52 Q122 25 163 15 L145 58 Q190 90 180 154 Q100 192 20 154Z'],
        ['Celestial Halo','M100 18 C162 18 190 58 190 100 C190 165 150 182 100 182 C50 182 10 165 10 100 C10 58 38 18 100 18Z'],
        ['Phantom Mask','M23 52 Q100 13 177 52 L182 112 L148 175 L100 151 L52 175 L18 112Z'],
        ['Ronin Helm','M29 81 L15 35 L61 52 Q100 15 139 52 L185 35 L171 81 L185 131 L152 174 L48 174 L15 131Z'],
        ['Phoenix Wings','M100 51 Q60 11 12 23 L29 78 L12 114 L53 162 L100 177 L147 162 L188 114 L171 78 L188 23 Q140 11 100 51Z'],
        ['Obsidian Visor','M43 32 L157 32 L187 77 L178 150 L146 175 L54 175 L22 150 L13 77Z'],
        ['Lotus Bloom','M100 12 Q134 44 135 70 Q169 36 189 52 Q194 101 163 124 Q192 137 164 169 L100 187 L36 169 Q8 137 37 124 Q6 101 11 52 Q31 36 65 70 Q66 44 100 12Z'],
        ['Starlight Tiara','M100 10 L123 61 L179 48 L163 101 L193 138 L142 163 L100 185 L58 163 L7 138 L37 101 L21 48 L77 61Z'],
        ['Deep Sea Shell','M100 19 Q164 19 186 78 L176 140 Q145 185 100 174 Q55 185 24 140 L14 78 Q36 19 100 19Z'],
        ['Forest Antlers','M48 75 L24 66 L14 23 L32 28 L44 52 L58 60 L54 15 L70 19 L83 53 L117 53 L130 19 L146 15 L142 60 L156 52 L168 28 L186 23 L176 66 L152 75 Q186 132 153 168 Q100 192 47 168 Q14 132 48 75Z'],
        ['Arcane Hood','M100 12 Q153 35 175 91 L190 154 Q100 195 10 154 L25 91 Q47 35 100 12Z'],
        ['Thunder Racer','M15 94 L70 17 L127 33 L185 12 L160 63 L190 106 L145 180 L55 180Z'],
        ['Abyssal Crown','M100 12 L125 57 L156 25 L157 77 L190 57 L174 149 L137 176 L63 176 L26 149 L10 57 L43 77 L44 25 L75 57Z'],
        ['Sun Disc','M100 11 L119 31 L147 22 L157 49 L185 58 L180 88 L194 110 L176 133 L175 163 L145 169 L124 189 L100 178 L76 189 L55 169 L25 163 L24 133 L6 110 L20 88 L15 58 L43 49 L53 22 L81 31Z'],
        ['Mecha Sentinel','M18 45 L50 45 L50 22 L150 22 L150 45 L182 45 L190 132 L154 177 L46 177 L10 132Z'],
        ['Spirit Fox','M20 28 L77 52 L123 52 L180 28 L171 91 Q190 132 147 173 L100 186 L53 173 Q10 132 29 91Z'],
        ['Meteor Ring','M100 12 Q153 12 183 55 L170 78 L193 120 Q169 181 108 188 L81 172 L46 181 L12 140 L24 112 L8 76 Q40 15 100 12Z'],
        ['Velvet Jester','M100 58 Q57 3 19 31 L30 88 L10 131 L46 175 L100 182 L154 175 L190 131 L170 88 L181 31 Q143 3 100 58Z'],
        ['Seraph Relic','M100 24 Q133 24 142 58 L183 21 L173 78 L193 108 L155 151 L140 179 L60 179 L45 151 L7 108 L27 78 L17 21 L58 58 Q67 24 100 24Z'],
        ['Realistic • Forged Steel','M100 20 Q155 20 177 72 L184 126 Q160 170 100 181 Q40 170 16 126 L23 72 Q45 20 100 20Z'],
        ['Realistic • Worn Leather','M100 17 Q163 21 179 82 L179 149 Q100 188 21 149 L21 82 Q37 21 100 17Z'],
        ['Realistic • Embroidered Textile','M100 23 Q158 23 177 86 L166 155 Q100 183 34 155 L23 86 Q42 23 100 23Z'],
        ['Realistic • Polished Ceramic','M100 14 Q167 18 183 84 Q192 138 148 169 Q100 190 52 169 Q8 138 17 84 Q33 18 100 14Z'],
        ['Realistic • Weathered Brass','M100 18 L155 32 L179 73 L188 126 L151 174 L49 174 L12 126 L21 73 L45 32Z']
    ];
    const NX_HAT_EMBLEMS={
        leaf:'M100 137 Q57 103 66 66 Q111 61 133 39 Q151 103 100 137 M100 137 L119 76 M104 111 L82 91',
        fang:'M54 74 L90 91 L76 140 L61 119Z M146 74 L110 91 L124 140 L139 119Z M91 67 L100 49 L109 67Z',
        vine:'M100 146 Q58 116 84 89 Q117 63 108 45 M99 111 Q48 110 63 74 Q89 74 99 111 M102 88 Q147 89 139 53 Q109 54 102 88',
        crystal:'M100 37 L142 84 L100 151 L58 84Z M100 37 L100 151 M58 84 L142 84',
        spike:'M100 39 L112 82 L150 66 L128 104 L150 135 L112 126 L100 158 L88 126 L50 135 L72 104 L50 66 L88 82Z',
        shield:'M100 46 L139 59 L136 108 Q129 132 100 150 Q71 132 64 108 L61 59Z M100 68 L100 126 M78 96 L122 96',
        bolt:'M112 42 L61 105 L94 105 L83 155 L141 81 L106 81Z',
        apple:'M100 80 Q73 51 57 84 Q43 120 77 147 Q90 151 100 142 Q110 151 123 147 Q157 120 143 84 Q127 51 100 80 M100 77 Q95 47 122 42 Q132 65 100 77',
        wave:'M50 104 Q73 57 103 88 Q128 113 150 70 Q143 131 107 129 Q83 114 50 143Z M60 80 Q83 57 103 73',
        moon:'M117 44 Q63 50 65 101 Q67 147 118 150 Q83 129 94 95 Q103 67 117 44 M134 57 L138 69 L150 73 L138 77 L134 89 L130 77 L118 73 L130 69Z',
        flame:'M100 151 Q54 133 70 95 Q76 81 86 69 Q84 96 101 105 Q120 83 105 40 Q150 76 139 119 Q130 148 100 151Z',
        snow:'M100 43 L100 157 M50 71 L150 129 M50 129 L150 71 M85 57 L100 71 L115 57 M85 143 L100 129 L115 143 M54 88 L72 84 L72 66 M128 134 L128 116 L146 112 M54 112 L72 116 L72 134 M128 66 L128 84 L146 88'
    };
    const NX_HAT_PALETTES=[['#edb75c','#fff0ad','#624221'],['#7734b0','#e0a4ff','#2e1b4a'],['#297e95','#99ffff','#143a50'],['#b73f55','#ffb9b3','#4c1d32'],['#344755','#b9d1df','#16232d'],['#3a986c','#c8ef93','#1a4737'],['#4655b4','#b9c9ff','#23295f'],['#b66b38','#ffdf9a','#4c3021']];
    function nxHatArt(family,index){
        const [id,name,base,light,dark,emblem]=family,[label,shape]=NX_HAT_STYLES[index],real=index>=20;
        const palette=real?[base,light,dark]:NX_HAT_PALETTES[(index+id*3)%NX_HAT_PALETTES.length];
        const [p,h,d]=palette;
        const accent=real?light:base;
        const stroke=real?2.3:4.5;
        let trim='';
        if(real){
            // Fine material-specific grain, seams, highlights and rivets.
            for(let j=0;j<35;j++){
                const y=25+j*4.5,x=22+(j*17+id*11)%25;
                trim+=index===21?'<path d="M'+x+' '+y+' l150 1" stroke="#24190f" opacity=".13" stroke-width=".7"/>':index===22?'<path d="M15 '+y+' H185" stroke="#ffffff" opacity=".15" stroke-width="1" stroke-dasharray="2 2"/>':'<path d="M'+x+' '+y+' Q100 '+(y-12)+' 183 '+(y-2)+'" fill="none" stroke="#fff" opacity=".09" stroke-width=".8"/>';
            }
            if(index===21||index===22)trim+='<path d="'+shape+'" fill="none" stroke="'+h+'" stroke-width="6" stroke-dasharray="1 5" opacity=".65"/>';
        }else{
            for(let j=0;j<5+(index%4);j++){
                const angle=j*360/(5+index%4),rad=70+(index%3)*3;
                trim+='<g transform="rotate('+angle+' 100 100)"><path d="M100 '+(100-rad)+' l9 14 -9 12 -9 -12Z" fill="'+accent+'" stroke="'+d+'" stroke-width="2"/><circle cx="100" cy="'+(100-rad+9)+'" r="2" fill="'+h+'"/></g>';
            }
        }
        const emblemFill=['snow','leaf','vine'].includes(emblem)?'none':'url(#gem)';
        const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 200 200"><defs><linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+h+'"/><stop offset=".22" stop-color="'+p+'"/><stop offset=".53" stop-color="'+(real?h:p)+'"/><stop offset=".84" stop-color="'+d+'"/><stop offset="1" stop-color="'+p+'"/></linearGradient><radialGradient id="gem" cx=".28" cy=".2" r=".9"><stop stop-color="#fff"/><stop offset=".33" stop-color="'+light+'"/><stop offset="1" stop-color="'+base+'"/></radialGradient><radialGradient id="inner"><stop stop-color="'+p+'"/><stop offset="1" stop-color="'+d+'"/></radialGradient><clipPath id="clip"><path d="'+shape+'"/></clipPath></defs><g transform="rotate(-90 100 100)" stroke-linejoin="round" stroke-linecap="round"><path d="'+shape+'" fill="#111a24" opacity=".35" transform="translate(2 5)"/><path d="'+shape+'" fill="url(#metal)" stroke="'+d+'" stroke-width="'+stroke+'"/><g clip-path="url(#clip)">'+trim+'<path d="M26 64 Q100 18 174 64 M28 146 Q100 181 172 146" fill="none" stroke="'+h+'" opacity=".65" stroke-width="'+(real?1.8:3)+'"/><ellipse cx="100" cy="104" rx="'+(real?49:56)+'" ry="'+(real?48:53)+'" fill="url(#inner)" stroke="'+d+'" stroke-width="3"/><ellipse cx="100" cy="104" rx="46" ry="45" fill="none" stroke="'+h+'" stroke-width="1.5" opacity=".7"/><path d="'+NX_HAT_EMBLEMS[emblem]+'" fill="'+emblemFill+'" stroke="'+light+'" stroke-width="'+(real?2.8:4)+'"/><path d="M46 51 Q80 29 121 37" stroke="#fff" stroke-width="'+(real?2.5:3.5)+'" opacity=".55" fill="none"/><path d="M54 157 Q100 174 146 157" stroke="'+d+'" stroke-width="3" fill="none" opacity=".65"/></g></g></svg>';
        return {id:'nx-'+id+'-'+index,label:name+' · '+label,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)};
    }
    const nxHatCatalog=new Map(NX_HAT_FAMILIES.map(f=>[f[0],NX_HAT_STYLES.map((_,i)=>nxHatArt(f,i))]));
    const nxHatImages=new Map(),nxHatBitmapIds=new WeakMap();
    function nxHatChoice(id){
        const skins=nxHatCatalog.get(id)||[];
        return skins.find(x=>x.id===cfg.hatSkins?.[id])||null;
    }
    function nxHatImage(id){
        const skin=nxHatChoice(id);if(!skin)return null;
        if(!nxHatImages.has(skin.id)){const image=new Image();image.src=skin.src;nxHatImages.set(skin.id,image);}
        return nxHatImages.get(skin.id);
    }
    function nxHatAssetId(img){
        if(!img||typeof img!=='object')return null;
        if(nxHatBitmapIds.has(img))return nxHatBitmapIds.get(img);
        const source=img.currentSrc||img.src||'';
        const match=typeof source==='string'&&source.match(/(?:^|\/)hat_(\d+)\.(?:png|webp)(?:[?#].*)?$/i);
        const id=match?Number(match[1]):null;
        return nxHatCatalog.has(id)?id:null;
    }
    function nxHatDraw(ctx,img,args){
        const id=nxHatAssetId(img);
        if(id===null||id===14||!nxHatChoice(id))return null;
        const shop=ctx.canvas?.id!=='game-canvas'&&!!ctx.canvas?.closest?.('#hat-menu');
        if(!shop){
            if(ctx.canvas?.id!=='game-canvas'||!alive||!ownPosition||performance.now()-lastPlayerTick>1000)return null;
            const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
            const dest=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?args.slice(4):null;
            if(!dest||!dest.every(Number.isFinite))return null;
            const [x,y,dw,dh]=dest,m=ctx.getTransform(),scale=Math.sqrt(Math.abs(m.a*m.d-m.b*m.c));
            const cx=x+dw/2,cy=y+dh/2,now=performance.now();
            const wearer=resolveWinterWearer(playerDirections,ownPosition,m.a*cx+m.c*cy+m.e,m.b*cx+m.d*cy+m.f,ctx.canvas.width,ctx.canvas.height,scale,myId,now,winterPositionHistory,winterRenderTracks);
            if(!wearer||wearer.id!==myId)return null;
        }
        const image=nxHatImage(id),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        if(!image?.complete||!image.naturalWidth||!w||!h)return null;
        const mapped=args.length===2?[...args,w,h]:args.length===4?args:args.length===8?[args[0]*image.naturalWidth/w,args[1]*image.naturalHeight/h,args[2]*image.naturalWidth/w,args[3]*image.naturalHeight/h,...args.slice(4)]:null;
        return mapped?{image,args:mapped}:null;
    }
    function nxHatShopUi(){
        let style=get('aio-nx-hat-style');
        if(!style){style=document.createElement('style');style.id='aio-nx-hat-style';(document.head||document.documentElement).append(style);}
        const css=[];
        for(const [id] of NX_HAT_FAMILIES){
            if(id===14)continue;
            const skin=nxHatChoice(id);if(!skin)continue;
            const selector='#hat-menu img[src*="hat_'+id+'." i],#hat-menu img[srcset*="hat_'+id+'." i]';
            css.push(selector+'{content:url('+JSON.stringify(skin.src)+')!important;object-fit:contain!important}');
        }
        const value=css.join('\n');if(style.textContent!==value)style.textContent=value;
    }

    const winterHatImages=new Map(), winterHatBitmaps=new WeakSet();
    const ALL_WINTER_SKINS=[...WINTER_HAT_SKINS,...nxHatCatalog.get(14).slice(20)];
    let hatSkinDraws=0;
    function validWinterSkin(id){return typeof id==='string'&&ALL_WINTER_SKINS.some(s=>s.id===id);}
    function selectedWinterSkin(){
        return ALL_WINTER_SKINS.find(s=>s.id===cfg.winterHatSkin)||ALL_WINTER_SKINS[0];
    }
    function winterHatImage(id){
        const skin=ALL_WINTER_SKINS.find(s=>s.id===id);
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
            const id=nxHatAssetId(source),winter=isWinterHatSource(source);
            if(id===null&&!winter)return result;
            return result.then(bitmap=>{if(winter)winterHatBitmaps.add(bitmap);if(id!==null)nxHatBitmapIds.set(bitmap,id);return bitmap;});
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
    function skinForWearer(wearer,self,targets,peers,now,ownSkin,applyOthers){
        if(!wearer)return 'original';
        if(wearer.id===self)return ownSkin;
        // Once the native wearer is identified, use its temporary game ID
        // rather than requiring relay coordinates to match every rendered frame.
        // Expire with the same lifetime as the existing peer connection.
        const exact=[...peers.values()].filter(p=>validGamePlayerId(p.gameId)&&p.gameId===wearer.id&&now>=p.at&&now-p.at<=3500);
        if(exact.length===1)return validWinterSkin(exact[0].hatSkin)?exact[0].hatSkin:'original';
        if(exact.length>1)return 'original';
        // Old clients without a game ID remain compatible with the original
        // conservative coordinate matching. Do not mix in other explicit IDs.
        const legacy=new Map([...peers].filter(([,p])=>!validGamePlayerId(p.gameId)));
        const matches=matchNexusPlayers(targets,legacy,now,self);
        for(const [id,target] of matches)if(target.id===wearer.id){
            const peer=legacy.get(id);
            return validWinterSkin(peer?.hatSkin)?peer.hatSkin:'original';
        }
        return applyOthers?ownSkin:'original';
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
        let skinId=selectedWinterSkin().id;
        if(!shopCanvas){
            const matrix=ctx.getTransform(),scale=Math.sqrt(Math.abs(matrix.a*matrix.d-matrix.b*matrix.c));
            const cx=x+dw/2,cy=y+dh/2;
            const screenX=matrix.a*cx+matrix.c*cy+matrix.e,screenY=matrix.b*cx+matrix.d*cy+matrix.f;
            const wearer=resolveWinterWearer(playerDirections,ownPosition,screenX,screenY,ctx.canvas.width,ctx.canvas.height,scale,myId,now,winterPositionHistory,winterRenderTracks);
            if(!wearer){hatSkinUnmatched++;return null;}
            const peers=cfg.nexusPeers&&cfg.nexusPublicConsent&&peerSocket?.readyState===1?nexusPeers:new Map();
            skinId=skinForWearer(wearer,myId,playerDirections,peers,now,selectedWinterSkin().id,!!cfg.winterHatForOthers);
        }
        if(skinId==='original')return null;
        const image=winterHatImage(skinId);
        if(!image?.complete||!image.naturalWidth||!image.naturalHeight)return null;
        let mapped;
        if(args.length===2)mapped=dest;
        else if(args.length===4)mapped=args;
        else if(args.length===8){
            const sx=image.naturalWidth/w,sy=image.naturalHeight/h;
            mapped=[args[0]*sx,args[1]*sy,args[2]*sx,args[3]*sy,...args.slice(4)];
        }else return null;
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

    function createHatSkinSection(){
        const section=document.createElement('section');section.id='aio-hat-skins';section.dataset.aioGroup='Hat skins';section.className='aio-appearance-section';
        const title=document.createElement('h3');title.className='aio-skin-heading';title.textContent='Hat skins';
        const tabs=document.createElement('div');tabs.className='aio-skin-tabs';tabs.style.cssText='display:flex;flex-wrap:wrap;gap:6px';
        const desc=document.createElement('p');desc.className='aio-appearance-desc';desc.textContent='Select one cosmetic per hat. New collections are local visual changes; existing Winter Hat peer choices remain supported. No gameplay stats change.';
        const status=document.createElement('p');status.className='aio-hat-selected';
        const grid=document.createElement('div');grid.className='aio-skin-grid';
        let active=14;
        function render(){
            for(const b of tabs.children)b.setAttribute('aria-pressed',String(Number(b.dataset.hatId)===active));
            grid.replaceChildren();
            const skins=active===14?ALL_WINTER_SKINS:[{id:'original',label:'Original'},...nxHatCatalog.get(active)];
            const selected=active===14?selectedWinterSkin().id:(nxHatChoice(active)?.id||'original');
            for(const skin of skins){
                const card=document.createElement('button');card.type='button';card.className='aio-skin-card';
                if(active===14)card.dataset.winterSkin=skin.id;
                card.classList.toggle('aio-skin-active',selected===skin.id);card.setAttribute('aria-pressed',String(selected===skin.id));
                const image=document.createElement('img');image.alt=skin.label;image.draggable=false;image.loading='lazy';image.decoding='async';
                if(skin.src)image.src=skin.src;
                else {const native=get('hat_menu_content')?.querySelector('img[src*="hat_'+active+'."]');if(native)image.src=native.getAttribute('src');else image.style.visibility='hidden';}
                const label=document.createElement('span');label.textContent=skin.label.replace(/^.* · /,'');
                card.append(image,label);card.addEventListener('click',e=>{
                    e.stopPropagation();
                    if(active===14){cfg.winterHatSkin=skin.id;if(skin.id!=='original')winterHatImage(skin.id);patchWinterHatUi();publishPeerPosition(performance.now());}
                    else {if(!cfg.hatSkins||typeof cfg.hatSkins!=='object'||Array.isArray(cfg.hatSkins))cfg.hatSkins={};cfg.hatSkins[active]=skin.id;nxHatImage(active);nxHatShopUi();}
                    save();render();
                });grid.append(card);
            }
            status.textContent='Selected: '+(skins.find(x=>x.id===selected)?.label||'Original');
        }
        for(const [id,name] of NX_HAT_FAMILIES){
            const tab=document.createElement('button');tab.type='button';tab.className='aio-skin-tab';tab.dataset.hatId=id;tab.textContent=name;tab.addEventListener('click',()=>{active=id;render();});tabs.append(tab);
        }
        const fallback=document.createElement('label');fallback.className='aio-row';
        const check=document.createElement('input');check.type='checkbox';check.id='aio-winter-hat-others';check.checked=!!cfg.winterHatForOthers;
        fallback.append(document.createTextNode('Apply my Winter Hat skin to non-NEXUS players'),check);check.addEventListener('change',()=>{cfg.winterHatForOthers=check.checked;save();});
        section.append(title,tabs,desc,status,grid,fallback);render();return section;
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',nxHatShopUi,{once:true});else nxHatShopUi();
    if(selectedWinterSkin().id!=='original')winterHatImage(selectedWinterSkin().id);

    function setupCanvasTheme(){
        const proto=window.CanvasRenderingContext2D?.prototype;
        if(!proto||proto.__nxSlateInstalled)return;
        Object.defineProperty(proto,'__nxSlateInstalled',{value:true});
        const orig={};
        for(const name of ['clearRect','beginPath','rect','roundRect','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','arcTo','arc','ellipse','closePath','fill','stroke','fillRect','strokeRect','drawImage','fillText','strokeText'])if(typeof proto[name]==='function')orig[name]=proto[name];
        const paths=new WeakMap(), frames=new WeakMap(), assets=new WeakMap(), pathObjects=new WeakMap();
        const spriteRecords=new WeakMap(), spriteCopies=new WeakMap();
        let spriteSerial=0;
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
            const c=this.canvas;if(smallSource(c)){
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
            const cosmetic=winterHatDraw(this,img,args)||nxHatDraw(this,img,args);
            if(cosmetic){hatSkinDraws++;return orig.drawImage.call(this,cosmetic.image,...cosmetic.args);}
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
        return JSON.stringify({version:'3.9.53',serverSwitch:{...switchStats},theme:cfg.gameTheme,hatSkin:cfg.winterHatSkin,hatSkinDraws,hatSkinUnmatched,gameVisible:hudPlaying,canvases:[...hudStats.canvases],drawCalls:hudStats.calls,restyledPanels:hudStats.rectangles,restyledImages:hudStats.images,restyledText:hudStats.text,spritePanels:hudStats.spritePanels,resourcePanels:hudStats.resourcePanels,cachedPanels:hudStats.cachedPanels,textSprites:hudStats.textSprites,nativeTooltipPaints:hudStats.nativeTooltipPaints||0,unmatchedStyles:[...hudStats.unmatched],path2D:hudStats.path2D,contextTypes:[...hudStats.contexts],zones:hudStats.zones,uiAssets:[...hudStats.assets],styles:[...hudStats.styles],dom},null,2);
    }




    // Sandbox purchases are ordinary hat requests (client packet 5).
    // Store confirmations (server packet 5, ID/state pairs) are authoritative.
    // Protocol: Sploop.io Socket API, GreasyFork 550560; Sploop++ 486388.
    // Keep ownership and retry schedules per game socket, not per life.
    const HAT_BUY_CATALOG=[
        ['Bush Hat',250],['Berserker Gear',5000],['Jungle Gear',3000],['Crystal Gear',5000],
        ['Spike Gear',1000],['Immunity Gear',4000],['Boost Hat',1500],['Apple Hat',150],
        ['Scuba Gear',4000],['Hood',3500],['Demolist',4000],['Winter Hat',700],["Pumpking's Curse",1000]
    ];
    const hatSessions=new WeakMap();
    const HAT_SEND_GAP=180,HAT_RETRY_MIN=3500,HAT_RETRY_MAX=30000;
    function hatSession(socket){
        let s=hatSessions.get(socket);
        if(!s){s={mode:null,started:false,states:new Map(),attempts:new Map(),nextSend:0,manualUntil:0};hatSessions.set(socket,s);}
        return s;
    }
    function startHatSession(socket,mode){
        const s=hatSession(socket);
        if(!s.started||mode!==null)s.mode=mode;
        s.started=true;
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
            s.states.set(id,state);
            if(state===1||state===2)s.attempts.delete(id);
        }
        if(socket===ws&&alive&&cfg.autoBuyHats)queueMicrotask(autoBuyHatTick);
    }
    function hatBuyList(content){
        if(!content)return null;
        const items=[...content.querySelectorAll('.menu-item')];
        if(items.length!==HAT_BUY_CATALOG.length)return null;
        const out=[];
        for(let i=0;i<items.length;i++){
            const item=items[i],header=item.querySelector('.header'),button=item.querySelector('.hat_action_button');
            const [name,price]=HAT_BUY_CATALOG[i];
            if(!header||!button||header.textContent.trim().toLowerCase()!==name.toLowerCase())return null;
            const state=button.textContent.trim().toUpperCase();
            if(state==='BUY'){
                const priceNode=item.querySelector('.hat_price_tag,.pricing');
                const raw=priceNode?.textContent.trim().replace(/[,\s]/g,'');
                if(!raw||!/^[0-9]+$/.test(raw)||Number(raw)!==price)return null;
            }else if(!['EQUIP','UNEQUIP','EQUIPPED'].includes(state))return null;
            out.push({id:i+1,state});
        }
        return out;
    }
    function hatSessionCatalog(s){
        // Prefer a complete server-provided catalog if the known first eleven
        // IDs agree. Otherwise retain the current thirteen-slot store order.
        const ids=[...s.states.keys()].sort((a,b)=>a-b);
        return ids.length===13&&ids.slice(0,11).every((id,i)=>id===i+1)?ids:Array.from({length:13},(_,i)=>i+1);
    }
    function hatPurchasePlan(s,list,now){
        const ids=hatSessionCatalog(s),owned=new Set(),missing=[],unknown=[];
        for(let i=0;i<ids.length;i++){
            const id=ids[i],state=s.states.get(id),dom=list?.[i]?.state;
            if(state===1||state===2||(state!==0&&dom&&dom!=='BUY')){
                owned.add(id);s.attempts.delete(id);
            }else if(state===0||dom==='BUY')missing.push(id);
            else unknown.push(id);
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
        const list=hatBuyList(get('hat_menu_content'));
        const plan=hatPurchasePlan(s,list,now);
        if(plan.owned.size===13){setText(status,'All 13 hats purchased · this server');return;}
        const progress=plan.owned.size+'/13 hats confirmed';
        if(!plan.missing.length){setText(status,progress+' · waiting for shop data');return;}
        if(creatorPending||millJob||socket.bufferedAmount>=2048||now<s.manualUntil||now<s.nextSend){
            setText(status,progress+' · waiting');return;
        }
        if(!plan.ready.length){setText(status,progress+' · retrying missing hats automatically');return;}
        const id=plan.ready[0],count=(s.attempts.get(id)?.count??0)+1;
        s.nextSend=now+HAT_SEND_GAP;
        s.attempts.set(id,{count,next:now+Math.min(HAT_RETRY_MAX,HAT_RETRY_MIN*2**Math.min(count-1,4))});
        try{
            if(socket===ws&&alive&&socket.readyState===1&&cfg.autoBuyHats){
                send(5,id);
                setText(status,progress+' · '+(count===1?'buying':'retrying')+' hat '+id);
            }
        }catch{setText(status,progress+' · waiting to retry');}
    }
    function retryMissingHats(){
        const s=ws&&hatSessions.get(ws);
        if(s){s.attempts.clear();s.nextSend=0;}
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
    function setupHatShop(){
        const menu=get('hat-menu'),content=get('hat_menu_content');
        if(!menu||!content||!menu.contains(content))return;
        if(!get('aio-hat-shop-style')){
            const style=document.createElement('style');style.id='aio-hat-shop-style';
            style.textContent=`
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
        paintHatShop();
        if(!winterUiObserver)observeWinterHatUi();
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
        save(); syncServerLock(); syncUI();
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
                const size=Math.max(20,Math.round(rect.height*(cfg.homeTheme?.62:1)));
                box.style.width=size+'px';box.style.height=size+'px';
                const left=cfg.homeTheme?rect.right-size-4:rect.right+5;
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
        if(!e.isTrusted&&!alive&&!opened&&target===preferredGesture&&(target.id==='sandbox-mode'||target.id==='server-select'))return;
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
        return ['a','b','c','d','e','f'].every(k=>Math.abs(a[k]-b[k])<0.0001);
    }
    function installLocalSpinRenderer(){
        const proto=window.CanvasRenderingContext2D?.prototype;
        if(!proto||proto.__nxLocalSpinInstalled||typeof proto.rotate!=='function')return;
        Object.defineProperty(proto,'__nxLocalSpinInstalled',{value:true});
        const rotate=proto.rotate,modified=new WeakMap(),localTracks=new WeakMap();
        proto.rotate=function(angle){
            if(this.canvas?.id!=='game-canvas'||!Number.isFinite(angle))return rotate.call(this,angle);
            const prior=modified.get(this);
            if(!holdSpinActive&&!prior)return rotate.call(this,angle);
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
            if(!holdSpinActive||!alive||!ownPosition||document.hidden)return rotate.call(this,angle);
            const scale=Math.hypot(matrix.a,matrix.b),now=performance.now();
            if(scale<0.05||now-lastPlayerTick>1000||
                Math.abs(matrix.b)>scale*0.001||Math.abs(matrix.c)>scale*0.001||
                matrix.a<=0||matrix.d<=0)return rotate.call(this,angle);
            const x=(matrix.e-this.canvas.width/2)/scale,y=(matrix.f-this.canvas.height/2)/scale;
            const centerDistance=Math.hypot(x,y),previous=localTracks.get(this);
            const recent=previous&&previous.started===holdSpinStarted&&now-previous.at<=500;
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
            localTracks.set(this,{x,y,at:now,offset,started:holdSpinStarted});
            const applied=spinAngleDiff(spinVisualAngle(now)+offset,0);
            const result=rotate.call(this,applied);
            modified.set(this,{native:angle,applied,after:this.getTransform()});
            return result;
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
        const peerCheck=root.querySelector('#aio-nexus-peers');if(peerCheck)peerCheck.checked=!!cfg.nexusPeers;
        const bgCheck=root.querySelector('#aio-peer-background');if(bgCheck)bgCheck.checked=!!cfg.nexusBackground;
        const state=!cfg.autoPowerMill?'Disabled':!alive?'Waiting for a match':!power?'Waiting for PowerMill upgrade':cfg.pauseForPlayers && nearby>0?'Paused · '+nearby+' nearby player(s)':cfg.pauseForPlayers && nearby===0 && waitingAfterPlayers()?'Paused · '+Math.max(0,(2000-(performance.now()-(clearSince??performance.now())))/1000).toFixed(1)+' s':playersBlocked()?'Waiting for player detection':(attacking||autoAttacking)?'Paused · attacking':effectiveMillCount()>=MILL_LIMIT?(millCount===null?'Estimated mill limit reached · awaiting counter':'PowerMill limit reached (8/8)'):restoreFault?'Paused · select a weapon manually':manualSelection||performance.now()<manualUntil?'Paused · manual selection':batchPending?'Waiting for placement confirmation':performance.now()<retryAt?'Paused · placement retry':!movement?'Waiting for movement':millLastTry&&ownPosition&&ownPosition.x===millLastTry.x&&ownPosition.y===millLastTry.y?'Waiting for next position':'Ready to place';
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
        if(foodKeyDown)return true;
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
        if(!value){if(creatorPending&&!creatorPending.manual)creatorCancelFood(true);secretModule=null;secretModuleAttempt=null;secretModuleStaged=null;secretModuleRevision=0;secretModuleVersion='';secretModuleStatus='Waiting for private module';}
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
    function setupSlate(panel, content) {
        panel.classList.add('aio-slate-panel');
        content.classList.add('aio-slate-content');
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
        const tabs=new Map([['automation','Automation'],['appearance','Appearance'],['hats','Hat skins'],['binds','Keybinds']]);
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
                    secret.append(p,b,status,retry);root.append(secret);
                    secretMountModule(secret);
                }
            }else if(secret)secret.remove();
        }
        if (!tabs.has(cfg.slateTab)||(cfg.slateTab==='secret'&&!secretAuthorized)) cfg.slateTab='automation';
        const signature=JSON.stringify([...tabs]);
        if (nav.dataset.signature!==signature) {
            nav.dataset.signature=signature; nav.replaceChildren();
            for (const [id,label] of tabs) {
                const b=document.createElement('button'); b.type='button'; b.dataset.slateTarget=id; b.textContent=label;
                b.addEventListener('click',()=>{if(id==='secret'){secretOpen();return;}cfg.slateTab=id;save();setupSlate(panel,content);});
                nav.append(b);
            }
        }
        for (const group of groups) group.classList.toggle('aio-slate-hidden',group.dataset.slateTab!==cfg.slateTab);
        if (root) {
            root.classList.toggle('aio-slate-hidden',!['automation','appearance','hats','binds','secret'].includes(cfg.slateTab));
            const groupName={automation:'Automation',appearance:'Appearance',hats:'Hat skins',binds:'Custom keybinds',secret:'Secret'}[cfg.slateTab];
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
            automation.innerHTML='<label class="aio-row">Auto PowerMill <input id="aio-power" type="checkbox"></label><label class="aio-row">Pause near players <input id="aio-pause-players" type="checkbox"></label><label class="aio-row">Player direction arrows <input id="aio-player-arrow-toggle" type="checkbox"></label><div id="aio-status"></div><label class="aio-row">Server switching lock <input id="aio-server-lock" type="checkbox"></label><div style="font:11px system-ui;color:#92b5c7;padding:2px 3px 8px">Unlock the server selector to switch servers.</div><label class="aio-row">Live server list <input id="aio-live-servers-toggle" type="checkbox"></label><label class="aio-row">Prefer busiest Frankfurt Sandbox on startup <input id="aio-prefer-frankfurt" type="checkbox"></label>';
            root.append(automation); collapseGroup(automation,'Automation');
            automation.querySelector('#aio-pause-players').addEventListener('change',e=>{cfg.pauseForPlayers=e.target.checked;save();syncUI();});
            automation.querySelector('#aio-player-arrow-toggle').addEventListener('change',e=>{cfg.showPlayerArrow=e.target.checked;save();renderPlayerArrow();syncUI();});
            automation.querySelector('#aio-prefer-frankfurt').addEventListener('change',e=>{cfg.preferFrankfurt=e.target.checked;save();syncUI();});
            automation.querySelector('#aio-live-servers-toggle').addEventListener('change',e=>{cfg.liveServers=e.target.checked;save();renderServerList();refreshServerDirectory();syncUI();});
            automation.querySelector('#aio-server-lock').addEventListener('change',e=>{setServerLock(e.target.checked);});
            automation.querySelector('#aio-power').addEventListener('change',e=>{cfg.autoPowerMill=e.target.checked;save();syncUI();});
            const autoHats=document.createElement('div');autoHats.className='aio-appearance-card';
            autoHats.innerHTML='<div class="aio-appearance-title">Hat purchases</div><div class="aio-appearance-desc">Sandbox only. Buy missing hats automatically, retry unconfirmed purchases with backoff and check ownership after reconnecting. Purchases reduce your score.</div><label class="aio-row">Auto buy all hats (Sandbox) <input id="aio-auto-hat-buy" type="checkbox"></label><div id="aio-auto-hat-status" style="font:11px system-ui;color:#92b5c7">Disabled</div>';
            automation.append(autoHats);
            autoHats.querySelector('#aio-auto-hat-buy').checked=!!cfg.autoBuyHats;
            autoHats.querySelector('#aio-auto-hat-buy').addEventListener('change',e=>{cfg.autoBuyHats=e.target.checked;if(cfg.autoBuyHats)retryMissingHats();save();queueMicrotask(autoBuyHatTick);});
            const peers=document.createElement('div');peers.className='aio-appearance-card';
            peers.innerHTML='<div class="aio-appearance-title">NEXUS peers</div><div class="aio-appearance-desc">Automatically discover participating NEXUS users on the same game server. The shared relay is configured centrally; no player URL or key is needed. When enabled, your in-game position, temporary game player ID and chosen hat skin are visible to anyone connected to the public server room.</div><label class="aio-row">Share position and show yellow arrows <input type="checkbox" id="aio-nexus-peers"></label><label class="aio-row">Share while tab is in background <input type="checkbox" id="aio-peer-background"></label><div id="aio-peer-status" style="font:11px system-ui;color:#92b5c7">Disabled</div><div id="aio-peer-detail" style="font:10px/1.5 system-ui;color:#aab8bf;overflow-wrap:anywhere"></div>';
            automation.append(peers);
            peers.querySelector('#aio-nexus-peers').addEventListener('change',e=>{cfg.nexusPeers=e.target.checked;cfg.nexusPublicConsent=e.target.checked;cfg.nexusDefaultOffered=true;save();disconnectPeers();if(e.target.checked)directoryNext=0;peerTick();});
            peers.querySelector('#aio-peer-background').addEventListener('change',e=>{cfg.nexusBackground=e.target.checked;save();peerTick();});
            const appearance=document.createElement('section');
            appearance.className='aio-appearance-section';
            appearance.innerHTML="<div class=\"aio-appearance-card\"><div class=\"aio-appearance-title\">Theme</div><div class=\"aio-appearance-desc\">Choose where the Slate style is applied.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Main menu theme</strong><small>Slate styling for the home screen.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-home-theme-toggle\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>In-game theme</strong><small>Slate styling for the game HUD and menus.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-game-theme-toggle\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><div class=\"aio-appearance-card\"><div class=\"aio-appearance-title\">Clean menu</div><div class=\"aio-appearance-desc\">Keep the Game page minimal. Other pages retain their native content.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Clean main menu</strong><small>Hide promotions and visual clutter on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-clean-menu\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><div class=\"aio-appearance-card\" data-clean-dependent=\"true\"><div class=\"aio-appearance-title\">Navigation</div><div class=\"aio-appearance-desc\">Use the top navigation to open other pages. Select Game to return to the clean menu.</div><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Show top navigation</strong><small>Profile, Shop, Game, Skins, Ranking and Quests when available.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-top-navigation\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Game logo</strong><small>Show the original logo on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-show-logo\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label><label class=\"aio-row aio-appearance-row\"><span class=\"aio-appearance-copy\"><strong>Account and extras</strong><small>Show account details and extra shortcuts on the Game page.</small></span><span class=\"aio-toggle-wrap\"><input id=\"aio-show-extras\" type=\"checkbox\" role=\"switch\"><span class=\"aio-switch-state\" aria-hidden=\"true\"></span></span></label></div><p class=\"aio-appearance-note\">Changes are saved automatically. Turn off Clean main menu to restore the native layout.</p>";
            const diagnosticRow=document.createElement('div');diagnosticRow.className='aio-row aio-appearance-diagnostic';
            const diagnosticBtn=document.createElement('button');diagnosticBtn.type='button';diagnosticBtn.className='aio-bind';diagnosticBtn.textContent='Copy HUD diagnostics';
            diagnosticBtn.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(hudDiagnostics());diagnosticBtn.textContent='Copied';}catch{const area=document.createElement('textarea');area.value=hudDiagnostics();area.readOnly=true;area.style.cssText='width:100%;height:130px;';diagnosticRow.after(area);area.select();}});
            diagnosticRow.append(document.createTextNode('Troubleshooting'),diagnosticBtn);appearance.append(diagnosticRow);
            root.append(appearance); collapseGroup(appearance,'Appearance');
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
            collapseGroup(binds,'Custom keybinds'); content.append(root); syncUI();
        }
        setupSlate(panel,content); restoreNative();
    }
    function initialize() {
        if(!cfg.nexusDefaultOffered){
            cfg.nexusDefaultOffered=true;
            const allowed=window.confirm('NEXUS peers: Enable yellow arrows and share your in-game position with other participating users on the same server, including while this tab is in the background? No nickname or game credentials are sent. You can turn either option off in Automation.');
            cfg.nexusPeers=allowed;cfg.nexusPublicConsent=allowed;cfg.nexusBackground=allowed;save();
        }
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
    setupCanvasTheme();
    installLocalSpinRenderer();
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