// NEXUS opt-in position relay. Cloudflare Durable Objects.
import { DurableObject } from 'cloudflare:workers';
const allowedOrigin=o=>o==='https://sploop.io'||(/^https:\/\/[a-z0-9-]+\.sploop\.io$/i.test(o||''));
const rankBadge=value=>Number.isInteger(value)&&value>=0&&value<=20?value:-1;
const position=m=>m&&m.t==='position'&&Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<=65535&&m.y>=0&&m.y<=65535;
// Relay only a bounded cosmetic ID, never image bytes or arbitrary URLs.
const gearSkin=value=>{
  if(!Array.isArray(value)||value.length!==2||!skinHat(value[0])||typeof value[1]!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(value[1])||(value[0]===14&&!communityId(value[1])))return null;
  return [value[0],value[1]];
};
// Community skins use a separate, persistent global catalog in the existing
// Durable Object namespace. Game rooms still send tiny cosmetic IDs only.
const skinHat=id=>Number.isInteger(id)&&((id>=1&&id<=11)||id===14);
const communityId=id=>typeof id==='string'&&/^u-[a-f0-9]{32}$/.test(id);
const skinRoute=p=>p==='/skins'||p==='/skins/remove'||/^\/skins\/u-[a-f0-9]{32}$/.test(p);
const skinHeaders=origin=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json','X-Content-Type-Options':'nosniff'});
const skinReply=(origin,status,data)=>new Response(JSON.stringify(data),{status,headers:skinHeaders(origin)});
const MAX_SKIN_JSON=96000,MAX_SKINS=200,SKIN_SIZE=128,MAX_PNG_B64=90000;
const cleanSkinName=name=>typeof name==='string'&&name.trim().length>=1&&name.trim().length<=32&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(name)?name.trim():null;
async function boundedSkinBody(req){
  if(Number(req.headers.get('Content-Length')||0)>MAX_SKIN_JSON)throw Error('Too large');
  const reader=req.body?.getReader();if(!reader)throw Error('Missing body');
  const decoder=new TextDecoder();let size=0,raw='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_SKIN_JSON){await reader.cancel();throw Error('Too large');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{reader.releaseLock();}
  return JSON.parse(raw);
}
// Strict 128x128, non-interlaced, 8-bit RGB/RGBA PNG only; validate chunk
// CRCs and bounded inflated scanlines before storage. Never serve SVG/HTML.
function skinPngStructure(b64){
  if(typeof b64!=='string'||b64.length>MAX_PNG_B64||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(b64))return null;
  let bytes;try{bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{return null;}
  if(bytes.length<45||bytes.length>67500||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return null;
  const view=new DataView(bytes.buffer),parts=[];let pos=8,channels=0,ended=false,gotData=false;
  while(pos+12<=bytes.length){
    const len=view.getUint32(pos),end=pos+8+len;
    if(end+4>bytes.length)return null;
    const type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
    let crc=0xffffffff;
    for(let i=pos+4;i<end;i++){crc^=bytes[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    if(((crc^0xffffffff)>>>0)!==view.getUint32(end))return null;
    if(pos===8){
      if(type!=='IHDR'||len!==13||view.getUint32(pos+8)!==SKIN_SIZE||view.getUint32(pos+12)!==SKIN_SIZE||bytes[pos+16]!==8||![2,6].includes(bytes[pos+17])||bytes[pos+18]||bytes[pos+19]||bytes[pos+20])return null;
      channels=bytes[pos+17]===6?4:3;
    }else if(type==='IDAT'){gotData=true;parts.push(bytes.subarray(pos+8,end));}
    else if(type==='IEND'){if(len!==0||!gotData||end+4!==bytes.length)return null;ended=true;break;}
    else if(!['sRGB','gAMA','cHRM','pHYs','iCCP','sBIT','tRNS','bKGD','eXIf','tEXt','zTXt','iTXt','cICP'].includes(type)||gotData)return null;
    pos=end+4;
  }
  return ended&&channels?{parts,channels}:null;
}
async function validSkinPng(b64){
  const structure=skinPngStructure(b64);if(!structure)return false;
  const stride=1+SKIN_SIZE*structure.channels,expected=SKIN_SIZE*stride;
  let reader,total=0;
  try{
    reader=new Blob(structure.parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      if(total+value.length>expected){await reader.cancel();return false;}
      for(let i=0;i<value.length;i++)if((total+i)%stride===0&&value[i]>4){await reader.cancel();return false;}
      total+=value.length;
    }
    return total===expected;
  }catch{return false;}finally{try{reader?.releaseLock();}catch{}}
}
async function skinCatalogRequest(req,env,storage){
  const origin=req.headers.get('Origin'),path=new URL(req.url).pathname;
  if(!allowedOrigin(origin))return new Response('Forbidden',{status:403});
  const reply=(status,data)=>skinReply(origin,status,data);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:skinHeaders(origin)});
  if(req.method==='GET'){
    if(path==='/skins')return reply(200,{version:1,skins:(await storage.get('skins:index'))||[]});
    const id=path.slice(7);
    if(!communityId(id))return reply(404,{error:'Not found'});
    const item=await storage.get('skin:'+id);
    return item?reply(200,item):reply(404,{error:'Not found'});
  }
  if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
  // Public uploads require an operator-controlled removal credential.
  const admin=env.NEXUS_SKIN_ADMIN_TOKEN;
  if(typeof admin!=='string'||admin.length<32)return reply(503,{error:'Uploads not enabled'});
  let body;try{body=await boundedSkinBody(req);}catch{return reply(400,{error:'Invalid upload'});}
  if(path==='/skins/remove'){
    if(!equal(req.headers.get('Authorization')||'','Bearer '+admin))return reply(403,{error:'Forbidden'});
    if(!communityId(body?.id))return reply(400,{error:'Invalid ID'});
    await storage.transaction(async tx=>{const index=(await tx.get('skins:index'))||[];await tx.delete('skin:'+body.id);await tx.put('skins:index',index.filter(x=>x.id!==body.id));});
    return reply(200,{ok:true});
  }
  if(path!=='/skins')return reply(405,{error:'Method not allowed'});
  const label=cleanSkinName(body?.label),hat=body?.hat,png=body?.png;
  if(!label||!skinHat(hat)||!await validSkinPng(png))return reply(400,{error:'Use a 128px PNG and a valid hat name'});
  const id='u-'+(await digest(hat+'|'+label+'|'+png)).slice(0,32),now=Date.now(),day=Math.floor(now/86400000);
  // Bounded daily counter; no raw IP, account or game name is retained.
  const actor=(await digest(admin+'|'+day+'|'+(req.headers.get('CF-Connecting-IP')||'unknown'))).slice(0,32);
  const item={id,hat,label,at:now};
  const result=await storage.transaction(async tx=>{
    const index=(await tx.get('skins:index'))||[];
    const existing=index.find(x=>x.id===id);if(existing)return {status:200,data:existing};
    if(index.length>=MAX_SKINS)return {status:507,data:{error:'Community store full'}};
    let rate=await tx.get('skins:rate');if(!rate||rate.day!==day)rate={day,total:0,actors:{}};
    if(rate.total>=100||(rate.actors[actor]||0)>=100)return {status:429,data:{error:'Daily upload limit'}};
    rate.total++;rate.actors[actor]=(rate.actors[actor]||0)+1;
    await tx.put('skin:'+id,{...item,png});
    await tx.put('skins:index',[item,...index]);
    await tx.put('skins:rate',rate);
    return {status:201,data:item};
  });
  return reply(result.status,result.data);
}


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


    const nxNoticeVersion=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2,3}$/.test(v);
    function nxVersionCompare(a,b){
        if(!nxNoticeVersion(a)||!nxNoticeVersion(b))return 0;
        const x=a.split('.').map(Number),y=b.split('.').map(Number);
        for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return Math.sign(d);}return 0;
    }

const secretRoutes=new Set(['/secret/login','/secret/session','/secret/logout','/secret/module','/secret/skin-remove','/secret/hud-defaults','/secret/update-notice']);
const secretHeaders=origin=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json'});
const secretResponse=(origin,status,data)=>new Response(JSON.stringify(data),{status,headers:secretHeaders(origin)});
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
async function secretAuth(req,env,storage){
  const origin=req.headers.get('Origin');
  if(!allowedOrigin(origin))return new Response('Forbidden',{status:403});
  const reply=(status,data={ok:false})=>secretResponse(origin,status,data);
  if(typeof env.NEXUS_SECRET_PASSWORD!=='string'||!env.NEXUS_SECRET_PASSWORD)return reply(503);
  const path=new URL(req.url).pathname,now=Date.now();
  const limit=path==='/secret/hud-defaults'?40000:1024;
  if(Number(req.headers.get('Content-Length')||0)>limit)return reply(413);
  let body;try{const raw=await req.text();if(raw.length>limit)return reply(413);body=JSON.parse(raw);}catch{return reply(400);}
  const hud=path==='/secret/hud-defaults'?nxHudClean(body?.defaults):null;
  if(path==='/secret/hud-defaults'&&!hud)return reply(400);
  if(path==='/secret/update-notice'&&!nxNoticeVersion(body?.version))return reply(400);
  const version=await digest(env.NEXUS_SECRET_PASSWORD);
  if(path==='/secret/login'){
    if(typeof body?.password!=='string'||body.password.length>128)return reply(400);
    const valid=equal(await digest(body.password),version);
    const token=hex(crypto.getRandomValues(new Uint8Array(32))),hash=await digest(token);
    const status=await storage.transaction(async tx=>{
      let attempts=await tx.get('secretAttempts');
      if(!attempts||now-attempts.at>=3600000)attempts={at:now,count:0};
      if(attempts.count>=5)return 429;
      if(!valid){attempts.count++;await tx.put('secretAttempts',attempts);return 401;}
      await tx.delete('secretAttempts');
      await tx.put('secretSession',{hash,version,expires:now+30*86400000});return 200;
    });
    return reply(status,status===200?{ok:true,token}:{ok:false});
  }
  if(typeof body?.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply(401);
  const hash=await digest(body.token);
  const valid=await storage.transaction(async tx=>{
    const session=await tx.get('secretSession');
    if(!session||session.expires<=now||!equal(session.version,version)||!equal(session.hash,hash))return false;
    if(path==='/secret/logout')await tx.delete('secretSession');
    if(path==='/secret/hud-defaults')await tx.put('hud:defaults:v1',hud);
    if(path==='/secret/update-notice'){
      const old=await tx.get('update:notice:v1');
      if(!nxNoticeVersion(old?.version)||nxVersionCompare(body.version,old.version)>=0)await tx.put('update:notice:v1',{version:body.version});
    }
    return true;
  });
  if(!valid)return reply(401);
  if(path==='/secret/skin-remove'){
    if(!communityId(body.id))return reply(400);
    const admin=env.NEXUS_SKIN_ADMIN_TOKEN;
    if(typeof admin!=='string'||admin.length<32)return reply(503);
    // Only the auth object may forward the operator credential; never
    // return it to the browser or accept a client-side "admin" flag.
    const catalog=env.ROOMS.get(env.ROOMS.idFromName('nexus-community-skins-v1'));
    const target=new URL('/skins/remove',req.url);
    const result=await catalog.fetch(new Request(target,{method:'POST',headers:{'Origin':origin,'Authorization':'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({id:body.id})}));
    if(!result.ok)return reply(result.status);
    const data=await result.json();
    return reply(data.ok===true?200:502,{ok:data.ok===true});
  }
  if(path==='/secret/module'){
    const key=env.NEXUS_MODULE_KEY;
    if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return reply(503);
    return reply(200,{ok:true,key});
  }
  return reply(200,{ok:true});
}
export default {
  async fetch(req,env){
    const path=new URL(req.url).pathname;
    if(path==='/hud-defaults'||path==='/update-notice'){
      const origin=req.headers.get('Origin');if(!allowedOrigin(origin))return new Response('Forbidden',{status:403});
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers:skinHeaders(origin)});
      if(req.method!=='GET')return skinReply(origin,405,{ok:false});
      return env.ROOMS.get(env.ROOMS.idFromName('nexus-creator-auth-v1')).fetch(req);
    }
    if(skinRoute(path))return env.ROOMS.get(env.ROOMS.idFromName('nexus-community-skins-v1')).fetch(req);
    if(secretRoutes.has(path)){
      const origin=req.headers.get('Origin');
      if(!allowedOrigin(origin))return new Response('Forbidden',{status:403});
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers:secretHeaders(origin)});
      if(req.method!=='POST')return secretResponse(origin,405,{ok:false});
      return env.ROOMS.get(env.ROOMS.idFromName('nexus-creator-auth-v1')).fetch(req);
    }
    const room=new URL(req.url).pathname.match(/^\/room\/([a-f0-9]{64})$/);
    if(!room)return new Response('NEXUS private relay',{status:404});
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||!allowedOrigin(req.headers.get('Origin')))return new Response('Forbidden',{status:403});
    return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(req);
  }
};
export class Room extends DurableObject {
  async fetch(req){
    if(new URL(req.url).pathname==='/update-notice'){
      const origin=req.headers.get('Origin');if(!allowedOrigin(origin)||req.method!=='GET')return new Response('Forbidden',{status:403});
      const notice=await this.ctx.storage.get('update:notice:v1');
      return skinReply(origin,200,{version:nxNoticeVersion(notice?.version)?notice.version:null});
    }
    if(new URL(req.url).pathname==='/hud-defaults'){
      const origin=req.headers.get('Origin');if(!allowedOrigin(origin)||req.method!=='GET')return new Response('Forbidden',{status:403});
      return skinReply(origin,200,{schema:2,settingsRevision:4,defaults:nxHudClean(await this.ctx.storage.get('hud:defaults:v1'))});
    }
    if(skinRoute(new URL(req.url).pathname))return skinCatalogRequest(req,this.env,this.ctx.storage);
    if(secretRoutes.has(new URL(req.url).pathname))return secretAuth(req,this.env,this.ctx.storage);
    if(this.ctx.getWebSockets().length>=64)return new Response('Room full',{status:429});
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({id:crypto.randomUUID(),last:0,accepted:0,ack:0});
    return new Response(null,{status:101,webSocket:client});
  }
  broadcast(sender,packet){
    const data=JSON.stringify(packet);
    for(const s of this.ctx.getWebSockets())if(s!==sender){try{s.send(data);}catch{}}
  }
  async webSocketMessage(ws,raw){
    if(typeof raw!=='string'||raw.length>256){ws.close(1008,'Invalid message');return;}
    let m;try{m=JSON.parse(raw);}catch{return;}
    const state=ws.deserializeAttachment();if(!state)return;
    const now=Date.now();
    if(m?.t==='hello'&&m.arrowVisibility===1){
      if(state.arrowVisibility===true)return;
      state.arrowVisibility=true;ws.serializeAttachment(state);
      try{ws.send(JSON.stringify({t:'status',count:this.ctx.getWebSockets().length,accepted:state.accepted||0,gearSkins:1,communitySkins:1,rankBadges:1,arrowVisibility:1}));}catch{}
      return;
    }
    if(!position(m)||now-state.last<400)return;
    if(m.arrowVisibility===1)state.arrowVisibility=true;
    const wasHidden=state.showYellow===false;
    state.showYellow=!(state.arrowVisibility===true&&m.showYellow===false);
    state.last=now;state.accepted=(state.accepted||0)+1;
    if(!state.ack||now-state.ack>=3000){
      try{ws.send(JSON.stringify({t:'status',count:this.ctx.getWebSockets().length,accepted:state.accepted,gearSkins:1,communitySkins:1,rankBadges:1,arrowVisibility:1}));}catch{}
      state.ack=now;
    }
    ws.serializeAttachment(state);
    const gear=gearSkin(m.gear);
    const packet={t:'position',id:state.id,x:m.x,y:m.y,rank:rankBadge(m.rank),showYellow:state.showYellow,...(gear?{gear}:{}),...(Number.isInteger(m.gameId)&&m.gameId>=0&&m.gameId<=65535?{gameId:m.gameId}:{}),...(["original","arctic","explorer","festive","royal","shadow","wolf","fox","penguin","owl","dragon","yeti","rabbit","reindeer","panda","snowman","viking","samurai","knight","astronaut","cyber","witch","mushroom","crystal","phantom","crown","face-cozy-knit","face-frosty"].includes(m.hatSkin)?{hatSkin:m.hatSkin}:{})};
    // Legacy clients do not honor showYellow; remove their previous arrow
    // and never send them hidden positions. Updated peers retain cosmetics.
    if(state.showYellow)this.broadcast(ws,packet);
    else for(const s of this.ctx.getWebSockets())if(s!==ws){
      try{
        if(s.deserializeAttachment()?.arrowVisibility===true)s.send(JSON.stringify(packet));
        else if(!wasHidden)s.send(JSON.stringify({t:'leave',id:state.id}));
      }catch{}
    }
  }
  async webSocketClose(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});}
  async webSocketError(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});try{ws.close(1011,'Connection error');}catch{}}
}
