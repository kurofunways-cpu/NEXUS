// NEXUS opt-in position relay. Cloudflare Durable Objects.
import { DurableObject } from 'cloudflare:workers';
const allowedOrigin=o=>o==='https://sploop.io'||(/^https:\/\/[a-z0-9-]+\.sploop\.io$/i.test(o||''));
const position=m=>m&&m.t==='position'&&Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<=65535&&m.y>=0&&m.y<=65535;
// Relay only a bounded cosmetic ID, never image bytes or arbitrary URLs.
const gearSkin=value=>{
  if(!Array.isArray(value)||value.length!==2||!Number.isInteger(value[0])||value[0]<1||value[0]>11||typeof value[1]!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(value[1]))return null;
  return [value[0],value[1]];
};
const secretRoutes=new Set(['/secret/login','/secret/session','/secret/logout','/secret/module']);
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
  let body;try{const raw=await req.text();if(raw.length>1024)return reply(413);body=JSON.parse(raw);}catch{return reply(400);}
  const path=new URL(req.url).pathname,now=Date.now();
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
    return true;
  });
  if(!valid)return reply(401);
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
    if(!position(m))return;
    const state=ws.deserializeAttachment();if(!state)return;
    const now=Date.now();if(now-state.last<400)return;
    state.last=now;state.accepted=(state.accepted||0)+1;
    if(!state.ack||now-state.ack>=3000){
      try{ws.send(JSON.stringify({t:'status',count:this.ctx.getWebSockets().length,accepted:state.accepted,gearSkins:1}));}catch{}
      state.ack=now;
    }
    ws.serializeAttachment(state);
    const gear=gearSkin(m.gear);
    this.broadcast(ws,{t:'position',id:state.id,x:m.x,y:m.y,...(gear?{gear}:{}),...(Number.isInteger(m.gameId)&&m.gameId>=0&&m.gameId<=65535?{gameId:m.gameId}:{}),...(["original","arctic","explorer","festive","royal","shadow","wolf","fox","penguin","owl","dragon","yeti","rabbit","reindeer","panda","snowman","viking","samurai","knight","astronaut","cyber","witch","mushroom","crystal","phantom","crown"].includes(m.hatSkin)?{hatSkin:m.hatSkin}:{})});
  }
  async webSocketClose(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});}
  async webSocketError(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});try{ws.close(1011,'Connection error');}catch{}}
}
