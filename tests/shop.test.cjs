// Run with node --test tests/shop.test.cjs and Playwright installed.
// Chromium gets only local fixtures. No game connection, account or real keys.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const source=read('NEXUS.user.js');
const errors=[];
let browser,desktop,mobile,Room;

function harness(){
    // Expose private bindings only inside the isolated test copy.
    window.fixture={cfg,nxShopLook,nxShopNames,nxShopDecode,nxShopGear,nxShopPath,nxShopFor,
        nxShopValid,nxShopReady,nxShopImage,nxVisualHat,nxAiHandAsset,nxRankForPlayer,nxBlockedUsers,
        nexusPeers,acceptPeerMessage,nxGlobalClean,nxCommunityFullFrame,scanPlayers,
        nxShopPt,nxCommunityLoad,nxCommunityRetry,nxHatCatalog,disconnectPeers,
        nxHudSnapshot,nxPeerWelcomeChoice,nxGlobalNativeClean,nxPadPressedEdges,nxMusicPlaylistId,nxNoticeShouldShow,
        directory(value){publishedRelay=value;nxCommunityBasePromise=null;},
        state({sender=false,hat=0,otherHat=0,near=false,sharing=true,legacy=false,consent=true}={}){
            alive=true;myId=sender?8:7;lastPlayerTick=performance.now();
            ownPosition={x:sender?1200:1000,y:1000,hat};playerDirections=[{id:sender?7:8,x:sender?1000:near?1005:1200,y:1000,hat:otherHat}];
            cfg.nexusPeers=sharing;cfg.nexusPublicConsent=consent;
            cfg.showNexusPeerArrows=true;
            ws={url:'wss://server.sploop.io/',readyState:1};
            peerSocket={url:'wss://test.invalid/room',readyState:1,bufferedAmount:0,close(){}};
            publishedRelay='wss://test.invalid';directoryReady=true;directoryNext=Infinity;
            peerRelayGear=!legacy;peerRelayArrowVisibility=true;peerLastSent=-Infinity;
            peerKey=JSON.stringify(peerConfig());window.sent=[];
        },
        publish(){publishPeerPosition(performance.now());return window.sent;},
        remote(){return nxShopFor(playerDirections[0],performance.now());},
        tick(){lastPlayerTick=performance.now();},
        leave(){alive=false;disconnectPeers();ws=null;cfg.nexusPeers=false;},
    };
}
async function client(touch=false){
    const viewport=touch?{width:390,height:844}:{width:1280,height:840};
    const page=await browser.newPage({viewport,hasTouch:touch});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,440));});
    await page.route('**/*',route=>{
        const url=new URL(route.request().url()),p=url.pathname;
        if(route.request().resourceType()==='document')return route.fulfill({contentType:'text/html',body:`<!doctype html>
            <meta name="viewport" content="width=device-width, initial-scale=1"><style>body{background:#121c26;margin:0}#pop-ui{position:fixed;inset:0;display:grid;place-items:center}</style>
            <canvas id="game-canvas" width="1000" height="600"></canvas>
            <div id="hat-menu" hidden><div id="hat_menu_content"><div class="menu-item"><img src="/img/entity/hat_1.png?v=123"><div class="header">Berserker Gear</div></div></div></div>
            <div id="pop-ui"><div id="pop-settings"><div class="pop-top"><div class="pop-title">SETTINGS</div></div>
            <div id="settingsContentContainer"><div><div>Graphics</div><input id="graphic" type="checkbox"></div>
            <div><div>Texture Packs</div></div><div><div>Keybinds</div></div></div></div></div>`});
        if(p.startsWith('/img/')&&!p.endsWith('/accessory65.png')){
            const size=p.includes('/arm')?48:p.includes('/body')?140:p.includes('/back')?300:256;
            const color=p.includes('accessory')?'#ffc361':p.includes('body')?'#72c6cd':'#5093b7';
            return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="50%" cy="50%" r="33%" fill="${color}" /></svg>`});
        }
        return route.fulfill({status:404,contentType:'application/json',body:'{}'});
    });
    await page.addInitScript({content:`
        if(!localStorage.getItem('SploopAIO.v3'))localStorage.setItem('SploopAIO.v3',JSON.stringify({nexusDefaultOffered:true,hudLanguage:'pt',nexusPeers:false,serverLock:false,gameTheme:false,homeTheme:false}));
        window.draws=[];
        const original=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
            if(this.canvas.id==='game-canvas')draws.push([(img.src||'bitmap').split('/').pop().split('?')[0],...args]);
            return original.apply(this,arguments);
        };
        WebSocket.prototype.send=function(data){window.sent.push(JSON.parse(data))};
        ${source.replace(/\}\)\(\);\s*$/,'('+harness.toString()+')();})();')}`});
    await page.goto('https://sploop.io/');
    await page.waitForSelector('[data-slate-target="shop"]');
    return page;
}
before(async()=>{
    const worker=read('relay/worker.js').replace("import { DurableObject } from 'cloudflare:workers';",'class DurableObject {}');
    ({Room}=await import('data:text/javascript;base64,'+Buffer.from(worker).toString('base64')));
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
    desktop=await client();mobile=await client(true);
});
after(async()=>{await browser?.close();assert.deepEqual(errors,[]);});
const button='#nx-shop .nx-shop-buttons button:first-child';
async function equip(page,slot,id){
    await page.click('#nx-shop [data-slot="'+slot+'"]');
    await page.click('#nx-shop [data-item="'+id+'"]');
    await page.click(button);
}
test('metadata, native settings groups, translated shop and persistence',async()=>{
    assert.ok(source.startsWith(read('NEXUS.meta.js').trim()));
    const p=desktop;
    assert.equal(await p.locator('[data-slate-target="native:Graphics"]').count(),1);
    assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),0);
    await p.click('[data-slate-target="shop"]');
    assert.equal(await p.locator('#nx-shop h3').innerText(),'Loja NEXUS');
    assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),13);
    await equip(p,0,2);await equip(p,1,3);await equip(p,2,2);
    assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[2,3,2]);
    assert.deepEqual(await p.evaluate(()=>[localStorage.skin,localStorage.accessory,localStorage.back].filter(Boolean)),[]);
    await p.reload();await p.waitForSelector('#nx-shop');
    assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[2,3,2]);
    await p.click(button);
    assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[0,3,2]);
    await p.click('#nx-shop .nx-shop-buttons button:last-child');
    assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[0,0,0]);
    assert.equal(await p.evaluate(()=>fixture.nxGlobalClean({shopItems:[2,3,2]}).shopItems),undefined);
});
test('mobile search, unavailable art, equip and clear',async()=>{
    const p=mobile;await p.tap('[data-slate-target="shop"]');
    await p.tap('#nx-shop [data-slot="1"]');
    assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),65);
    await p.fill('#nx-shop input','#65');
    await p.waitForFunction(()=>document.querySelector('.nx-shop-buttons button').textContent==='Indisponível');
    assert.ok(await p.isDisabled(button));
    await p.fill('#nx-shop input','not-an-item');assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),0);
    await p.tap('#nx-shop [data-slot="2"]');
    assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),46);
    await p.fill('#nx-shop input','asas de dragao');
    assert.equal(await p.locator('#nx-shop .nx-shop-grid button').count(),1);
    await p.fill('#nx-shop input','Dragon');await p.tap(button);
    assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[0,0,2]);
    for(const viewport of [{width:390,height:844},{width:900,height:410}]){
        await p.setViewportSize(viewport);
        await p.waitForFunction(()=>Math.abs(document.querySelector('#pop-settings').offsetWidth-innerWidth)<30);
        assert.ok(await p.evaluate(()=>document.querySelector('#aio-options').scrollWidth<=document.querySelector('#aio-options').clientWidth+1));
    }
    await p.tap(button);assert.deepEqual(await p.evaluate(()=>fixture.nxShopLook),[0,0,0]);
});
test('catalog IDs and every outfit combination round-trip with the longest Community ID',async()=>{
    const result=await desktop.evaluate(()=>{
        const f=fixture,skin=[14,'u-'+'a'.repeat(32)],sets=f.nxShopNames.map(m=>[0,...m.keys()]);
        let total=0,maxLength=0;
        for(const slot of [1,2])for(const id of f.nxShopNames[slot].keys())if(!f.nxShopPt[slot][id])throw Error('Missing translation');
        for(const h of sets[0])for(const a of sets[1])for(const b of sets[2]){
            const look=[h,a,b],wire=f.nxShopGear(skin,look),decoded=f.nxShopDecode(wire);
            if(String(decoded.gear)!==String(skin)||String(decoded.shop)!==String(h||a||b?look:null))throw Error(String(look));
            total++;maxLength=Math.max(maxLength,wire[1].length);
        }
        for(const [id,items] of f.nxHatCatalog)for(const item of items){
            const base=[id,item.id];
            if(String(f.nxShopDecode(f.nxShopGear(base,[13,1,1])).gear)!==String(base))throw Error(item.id);
        }
        for(const item of [null,[],[1,2],{},[12,0,0],[1,66,2],[1,1,47],[0,'1',2],[-1,1,2],[1,1,2,3]])
            if(f.nxShopValid(item))throw Error('invalid selection');
        for(const wire of [null,{},[],[1,42],[1,'nx1-12010200'],[1,'nx1-01990200'],[1,'nx1-01029900'],
                            [1,'nx1-01010200-url'],[1,'nx1-01010212-x'],[1,'nx1-01010214-unknown'],[1,'nx1-01010200'+'x'.repeat(50)]]){
            if(f.nxShopDecode(wire).shop)throw Error('invalid gear');
        }
        return {total,maxLength};
    });
    assert.deepEqual(result,{total:14*66*47,maxLength:47});
});
async function relay(payload,hidden=false,suppressed=false){
    const room=new Room(),log=[];
    const state={id:'11111111-1111-1111-1111-111111111111',last:0,ack:0,accountWanted:suppressed};
    const sender={deserializeAttachment:()=>state,serializeAttachment:s=>Object.assign(state,s),send(){},close(){throw Error('Worker rejected packet');}};
    const receiver={deserializeAttachment:()=>({arrowVisibility:true}),send:raw=>log.push(JSON.parse(raw))};
    const old={deserializeAttachment:()=>({}),send:raw=>log.push(JSON.parse(raw))};
    room.ctx={getWebSockets:()=>[sender,receiver,old]};room.env={};
    const raw=JSON.stringify({...payload,showYellow:!hidden});
    assert.ok(raw.length<=256);
    await room.webSocketMessage(sender,raw);
    assert.equal(log[0].t,'position');assert.equal(log[1].t,hidden?'leave':'position');
    return log[0];
}
async function sendLook(look){
    return desktop.evaluate(look=>{
        const f=fixture;f.state({sender:true});f.nxShopLook.splice(0,3,...look);
        const packet=f.publish().find(x=>x.t==='position');f.leave();return packet;
    },look);
}
test('real Worker message handler delivers outfit between separate browser contexts and clears on removal',async()=>{
    const payload=await sendLook([14,64,46]);
    assert.deepEqual(payload.gear,[1,'nx1-14644600']);
    const packet=await relay(payload,true);
    const removed=await relay(await sendLook([0,0,0]));
    assert.equal((await relay(payload,false,true)).gear,undefined);
    assert.deepEqual(await mobile.evaluate(([packet,removed])=>{
        const f=fixture;f.state();const now=performance.now();
        f.acceptPeerMessage(JSON.stringify(packet),now);
        const received=f.remote();
        f.acceptPeerMessage(JSON.stringify(removed),now);
        const cleared=f.remote();f.leave();return [received,cleared];
    },[packet,removed]),[[14,64,46],null]);
    const community=[14,'u-'+'b'.repeat(32)];
    const gear=await desktop.evaluate(g=>fixture.nxShopGear(g,[14,65,46]),community);
    const forwarded=await relay({...payload,gear,x:65535,y:65535,gameId:65535,hatSkin:'face-cozy-knit',rank:20});
    assert.deepEqual(await mobile.evaluate(g=>fixture.nxShopDecode(g),forwarded.gear),{gear:community,shop:[14,65,46]});
});
test('opt-out, legacy relay, stale, distant, blocked, duplicate and departing peers',async()=>{
    const packet=await relay(await sendLook([14,1,2]));
    const outcomes=await mobile.evaluate(p=>{
        const f=fixture,out=[],receive=data=>f.acceptPeerMessage(JSON.stringify(data),performance.now());
        f.state({consent:false});out.push(f.publish().length===0);receive(p);out.push(!f.remote());
        f.state({legacy:true});out.push(!f.publish()[0].gear);
        f.state();receive(p);const peer=f.nexusPeers.get(p.id);
        peer.at-=3501;out.push(!f.remote());
        receive({...p,x:5000});out.push(!f.remote());
        receive(p);f.nexusPeers.get(p.id).accountId='blocked';
        f.nxBlockedUsers.set('blocked',{});out.push(!f.remote());f.nxBlockedUsers.clear();
        const second=p.id.replace('1','2');receive({...p,id:second});out.push(!f.remote());
        receive({t:'leave',id:second});out.push(!!f.remote());
        receive({t:'leave',id:p.id});out.push(!f.remote());
        receive({...p,gameId:null});out.push(!f.remote());
        receive({...p,gear:[1,'nx1-99999900']});out.push(!f.remote());
        receive(p);f.disconnectPeers();out.push(!f.remote()&&!f.nexusPeers.size);f.leave();return out;
    },packet);
    assert.deepEqual(outcomes,Array(12).fill(true));
});
async function render(page,{look=[2,3,2],packet=null,hat=0,near=false,native=false,bitmap=false}={}){
    return page.evaluate(async({look,packet,hat,near,native,bitmap})=>{
        const f=fixture;
        const paths=['skins/body0','skins/accessory1','skins/back1','skins/arm0','entity/hat_1','entity/hat_14','entity/hat_11','items/berry_farm'];
        for(const [i,id] of look.entries())if(id)paths.push(f.nxShopPath(i,id));
        const images=paths.map(f.nxShopImage);
        await Promise.all(images.map(img=>img.decode().catch(()=>{})));
        const body=bitmap?await createImageBitmap(images[0]):images[0];
        const c=document.querySelector('#game-canvas').getContext('2d');
        f.state({hat:packet?0:hat,otherHat:packet?hat:0,near});
        f.nxShopLook.splice(0,3,...(packet?[0,0,0]:look));
        if(packet)f.acceptPeerMessage(JSON.stringify(packet),performance.now());
        window.draws=[];c.clearRect(0,0,1000,600);c.save();c.translate(packet?700:500,300);c.rotate(.35);
        if(native)c.drawImage(images[2],-75,-75,150,150);
        c.drawImage(images[3],11,11,24,24);
        c.drawImage(body,-35,-35,70,70);
        if(native)c.drawImage(images[1],-64,-64,128,128);
        if(hat===2)c.drawImage(images[4],-74,-64,128,128);
        if(hat===12)c.drawImage(images[5],-64,-64,128,128);
        c.drawImage(images[7],200,200,128,128);
        c.restore();f.leave();return window.draws.map(a=>a[0]);
    },{look,packet,hat,near,native,bitmap});
}
test('native body, arm, avatar rotation, selected layers, bitmap, no duplicate hats or hidden scenery',async()=>{
    const packet=await relay(await sendLook([2,3,2]));
    const expected=['arm0.png','back2.png','body0.png','accessory3.png','hat_1.png','berry_farm.png'];
    assert.deepEqual(await render(desktop),expected);
    assert.deepEqual(await render(mobile,{packet}),expected);
    assert.deepEqual(await render(mobile,{packet,bitmap:true}),expected.map(x=>x==='body0.png'?'bitmap':x));
    assert.deepEqual(await render(desktop,{hat:12,native:true}),['back2.png','arm0.png','body0.png','accessory3.png','hat_1.png','berry_farm.png']);
    assert.deepEqual(await render(mobile,{hat:2,look:[11,0,0],native:true}),['back1.png','arm0.png','body0.png','accessory1.png','hat_11.png','berry_farm.png']);
});
test('ambiguous and concealed wearers, missing layer and no selection keep originals',async()=>{
    const expected=['back1.png','arm0.png','body0.png','accessory1.png','berry_farm.png'];
    for(const settings of [{near:true},{hat:1},{hat:10},{look:[0,65,0]},{look:[0,0,0]}])
        assert.deepEqual(await render(desktop,{...settings,native:true}),expected);
});
test('winter family mapping, arm sprite detection and player records',async()=>{
    assert.deepEqual(await desktop.evaluate(()=>{
        const f=fixture,p=new Uint8Array(39);p[0]=20;p[3]=7;p[14]=255;p[12]=12;
        p[22]=8;p[33]=255;p[31]=13;
        const scan=f.scanPlayers(p,7);
        return [f.nxVisualHat(scan.hat),f.nxVisualHat(scan.directions[0].hat),f.nxAiHandAsset('/img/skins/arm12.png?v=1'),
            f.nxAiHandAsset('hand0.webp'),f.nxAiHandAsset('/img/items/berry_farm.png'),f.scanPlayers(p.subarray(1),7)];
    }),[14,13,true,true,false,null]);
});
test('a directory failure keeps Community skins, a confirmed deletion clears the item and favorite',async()=>{
    const result=await desktop.evaluate(async()=>{
        const f=fixture,id='u-'+'c'.repeat(32),key='2:'+id;
        f.cfg.hatSkins={2:id};f.cfg.communitySkins=[{hat:2,id,label:'Test'}];f.cfg.hatSkinFavorites=[key,'14:original'];
        const snapshot=()=>[f.cfg.hatSkins[2]===id,f.cfg.communitySkins.length,f.cfg.hatSkinFavorites.length];
        f.directory('');await f.nxCommunityLoad(id);const offline=snapshot();
        f.nxCommunityRetry.delete(id);f.directory('wss://sploop.io');await f.nxCommunityLoad(id);
        return [offline,snapshot()];
    });
    assert.deepEqual(result,[[true,1,2],[false,0,1]]);
});
test('blocked, hidden and stale ranks, sharing preferences and global defaults',async()=>{
    const result=await desktop.evaluate(()=>{
        const f=fixture,player={id:8,x:1200,y:1000,hat:2};
        const peer={...player,rank:7,gameId:8,accountId:'blocked',at:10};
        const rank=(now=10,sharing=true)=>f.nxRankForPlayer(player,7,3,new Map([['p',peer]]),now,sharing);
        const shown=rank();f.nxBlockedUsers.set(peer.accountId,{});
        const blocked=rank();f.nxBlockedUsers.clear();
        const stale=rank(3511),disabled=rank(12,false);player.hat=10;
        const defaults=f.nxHudSnapshot(true).preferences;
        const decline=f.nxPeerWelcomeChoice('pt',false);
        return [shown,blocked,stale,disabled,rank(),decline.nexusPublicConsent,decline.nexusPeers,
            'shopItems' in defaults,'nexusPublicConsent' in defaults,'nexusPeers' in defaults,
            f.nxGlobalNativeClean({volume:10,account:true,token:true})];
    });
    assert.deepEqual(result,[7,-1,-1,-1,-1,false,false,false,false,false,{volume:'10'}]);
});
test('settings navigation, language switching, input edges, playlist validation and update checks',async()=>{
    const p=desktop;
    for(const id of ['automation','appearance','hats','binds','gamepad','sounds','rank','skid','native:Graphics','language']){
        await p.click('[data-slate-target="'+id+'"]');
        assert.equal(await p.locator('#aio-slate-nav .aio-active').getAttribute('data-slate-target'),id);
    }
    await p.selectOption('#nx-hud-language','en');await p.click('[data-slate-target="shop"]');
    assert.equal(await p.locator('#nx-shop h3').innerText(),'NEXUS Shop');
    assert.equal(await p.locator('#nx-shop [data-slot="1"]').innerText(),'Accessories');
    assert.deepEqual(await p.evaluate(()=>{
        const f=fixture,buttons=[{pressed:true},{value:.2}],prior=[];
        const first=f.nxPadPressedEdges(buttons,prior,true),held=f.nxPadPressedEdges(buttons,prior,true);
        return [first,held,f.nxMusicPlaylistId('https://www.youtube.com/playlist?list=PLabcdefghij'),
            f.nxMusicPlaylistId('https://other.invalid/?list=PLabcdefghij'),
            f.nxNoticeShouldShow('3.9.170','3.9.99',null),f.nxNoticeShouldShow('3.9.170','3.9.169','3.9.170')];
    }),[[0],null,'PLabcdefghij',null,true,false]);
});
test('invalid saved preferences and malformed packets do not break settings or install cosmetics',async()=>{
    await desktop.evaluate(()=>localStorage.setItem('SploopAIO.v3',JSON.stringify({nexusDefaultOffered:true,native:'bad',
        shopItems:[12,10,5],collapsed:42,slateTab:'shop',nexusPeers:true,nexusPublicConsent:false})));
    await desktop.reload();await desktop.waitForSelector('#nx-shop');
    assert.deepEqual(await desktop.evaluate(()=>{
        const f=fixture;
        for(const raw of ['null','{',' '.repeat(513),JSON.stringify({t:'position',id:'-'.repeat(36),x:1,y:1})])
            f.acceptPeerMessage(raw,performance.now());
        return [f.nxShopLook,f.cfg.nexusPeers,f.nexusPeers.size,typeof f.cfg.native];
    }),[[0,0,0],false,0,'object']);
});
