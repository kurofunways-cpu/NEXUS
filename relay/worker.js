// NEXUS opt-in position relay. Cloudflare Durable Objects.
import { DurableObject } from 'cloudflare:workers';
const allowedOrigin=o=>o==='https://sploop.io'||(/^https:\/\/[a-z0-9-]+\.sploop\.io$/i.test(o||''));
const position=m=>m&&m.t==='position'&&Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<=65535&&m.y>=0&&m.y<=65535;
export default {
  async fetch(req,env){
    const room=new URL(req.url).pathname.match(/^\/room\/([a-f0-9]{64})$/);
    if(!room)return new Response('NEXUS private relay',{status:404});
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||!allowedOrigin(req.headers.get('Origin')))return new Response('Forbidden',{status:403});
    return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(req);
  }
};
export class Room extends DurableObject {
  async fetch(req){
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
    if(typeof raw!=='string'||raw.length>128){ws.close(1008,'Invalid message');return;}
    let m;try{m=JSON.parse(raw);}catch{return;}
    if(!position(m))return;
    const state=ws.deserializeAttachment();if(!state)return;
    const now=Date.now();if(now-state.last<400)return;
    state.last=now;state.accepted=(state.accepted||0)+1;
    if(!state.ack||now-state.ack>=3000){
      try{ws.send(JSON.stringify({t:'status',count:this.ctx.getWebSockets().length,accepted:state.accepted}));}catch{}
      state.ack=now;
    }
    ws.serializeAttachment(state);
    this.broadcast(ws,{t:'position',id:state.id,x:m.x,y:m.y,...(Number.isInteger(m.gameId)&&m.gameId>=0&&m.gameId<=65535?{gameId:m.gameId}:{}),...(["original","arctic","explorer","festive","royal","shadow","wolf","fox","penguin","owl","dragon","yeti","rabbit","reindeer","panda","snowman","viking","samurai","knight","astronaut","cyber","witch","mushroom","crystal","phantom","crown"].includes(m.hatSkin)?{hatSkin:m.hatSkin}:{})});
  }
  async webSocketClose(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});}
  async webSocketError(ws){const s=ws.deserializeAttachment();if(s)this.broadcast(ws,{t:'leave',id:s.id});try{ws.close(1011,'Connection error');}catch{}}
}
