const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require('playwright');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
const source=read('NEXUS.user.js');
const notice='#nx-duplicate-install';
let browser;
before(async()=>{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});});
after(async()=>{await browser?.close();});

test('keep one update identity and matching versions',()=>{
    const meta=read('NEXUS.meta.js').trim();
    assert.ok(source.startsWith(meta));
    const field=key=>meta.split('\n').filter(line=>line.startsWith('// @'+key+' ')).map(line=>line.split(/\s+/).slice(2).join(' '));
    assert.deepEqual(field('name'),['NEXUS for Sploop.io']);
    assert.deepEqual(field('namespace'),['sploop.local.aio']);
    const version=source.match(/const NX_VERSION='([\d.]+)'/)[1];
    assert.deepEqual(field('version'),[version]);
    assert.ok(read('README.md').includes('NEXUS.user.js?v='+version+')'));
});

// A single init script gives a deterministic injection order before the body exists.
async function open(t,context,...scripts){
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(5000);
    page.on('pageerror',err=>errors.push(err.message));
    t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
    await page.route('**/*',route=>route.request().resourceType()==='document'
        ?route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><body></body>'})
        :route.fulfill({status:404,body:'{}'}));
    await page.addInitScript({content:`
        if(!localStorage.getItem('SploopAIO.v3'))localStorage.setItem('SploopAIO.v3',JSON.stringify({
            hudLanguage:'pt',nexusDefaultOffered:true,nexusPeers:false,serverLock:false,gameTheme:false,homeTheme:false
        }));
        let intervals=0;
        const timer=window.setInterval;
        window.setInterval=(...args)=>{intervals++;return timer(...args);};
        const snapshot=()=>[window.alert,WebSocket,WebSocket.prototype.send,WebSocket.prototype.close,
            CanvasRenderingContext2D.prototype.drawImage,intervals,localStorage.getItem('SploopAIO.v3')];
        const nativeSocket=WebSocket;
        ${scripts[0]}
        const first=snapshot();
        ${scripts.slice(1).join('\n;\n')}
        window.unchanged=first.every((v,i)=>v===snapshot()[i]);
        window.started=WebSocket!==nativeSocket;
    `});
    await page.goto('https://sploop.io/');
    return page;
}

test('two more injections leave hooks, timers and settings intact and show one dismissible warning',async t=>{
    const context=await browser.newContext({hasTouch:true,viewport:{width:360,height:720}});
    const p=await open(t,context,source,source,source);
    assert.ok(await p.evaluate(()=>started&&unchanged));
    assert.equal(await p.locator(notice).count(),1);
    assert.match(await p.locator(notice).innerText(),/desative “Sploop.io All-in-One”/);
    const box=await p.locator(notice).boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=360);
    await p.getByRole('button',{name:'Fechar',exact:true}).tap();
    await p.addScriptTag({content:source});
    assert.equal(await p.locator(notice).count(),0);
    const other=await open(t,context,source);
    for(let i=0;i<2;i++){
        assert.ok(await other.evaluate(()=>started));
        assert.equal(await other.locator(notice).count(),0);
        if(!i)await other.reload();
    }
});

test('legacy canvas hooks prevent a second startup before settings or timers change',async t=>{
    const legacy=`Object.assign(CanvasRenderingContext2D.prototype,{__nxSlateInstalled:true,__nxLocalSpinInstalled:true});`;
    const p=await open(t,await browser.newContext(),legacy,source);
    assert.ok(await p.evaluate(()=>unchanged&&!started));
    assert.equal(await p.locator(notice).count(),1);
});

test('a late All-in-One wrapper triggers a warning without replacing its hooks',async t=>{
    // Keep the 3.9.168 function literal intact to detect compatibility regressions.
    const old=`WebSocket.prototype.close=function(...args){
        if(switchSockets.has(this)&&performance.now()<=switchIntentUntil&&this.readyState===1&&(args[0]===undefined||args[0]===1000)&&!args[1]){
            switchClose.set(this,{at:performance.now()});
        }
        try{return originalClose.apply(this,args);}catch(e){switchClose.delete(this);throw e;}
    };
    window.legacyClose=WebSocket.prototype.close;`;
    const p=await open(t,await browser.newContext(),source,old);
    assert.ok(await p.evaluate(()=>WebSocket.prototype.close===legacyClose));
    assert.equal(await p.locator(notice).count(),1);
});

test('an unrelated wrapper and a single canvas flag do not trigger a warning',async t=>{
    const p=await open(t,await browser.newContext(),'CanvasRenderingContext2D.prototype.__nxSlateInstalled=true;',source,
        'const prev=WebSocket.prototype.close;WebSocket.prototype.close=function(...args){return prev.apply(this,args);};');
    assert.ok(await p.evaluate(()=>started));
    assert.equal(await p.locator(notice).count(),0);
});
