import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { browserCandidates,findBrowser,browserArgs,launchDesktop,createDesktopLifecycle } from '../src/desktop.mjs';
import { server as realServer } from '../src/web-server.mjs';
test('desktop discovers installed browsers and prefers Edge',async()=>{
 const env={ProgramFiles:'C:/Program Files','ProgramFiles(x86)':'C:/Program Files (x86)',LOCALAPPDATA:'C:/Users/Test/AppData/Local'};
 const options=browserCandidates(env);
 assert.ok(options[0].endsWith('msedge.exe'));
 assert.equal(await findBrowser(env,async p=>{if(p!==options[1])throw Error('not installed');}),options[1]);
 assert.ok(browserArgs('http://127.0.0.1:1234','profile').includes('--app=http://127.0.0.1:1234'));
 assert.ok(browserArgs('http://127.0.0.1:1234','profile').includes('--no-proxy-server'));
});
test('desktop survives immediate browser launcher exit, connects later and keeps server alive on reload',async()=>{
 let removed=false,connected=false;
 await launchDesktop({
   platform:'win32',env:{},locate:async()=>'edge.exe',httpServer:realServer,makeProfile:async()=>'test-profile',
   lifecycleOptions:{startupTimeoutMs:1500,idleTimeoutMs:1500,closeGraceMs:120},
   spawnBrowser:(exe,args,opts)=>{
     assert.equal(exe,'edge.exe');assert.equal(opts.shell,false);
     const url=args.find(a=>a.startsWith('--app=')).slice(6);
     assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
     const child=new EventEmitter();
     setImmediate(()=>child.emit('exit',0,null)); // real Edge hand-off regression
     setTimeout(async()=>{
       try{
         const page=await fetch(url);assert.equal(page.status,200);
         assert.match(await page.text(),/StudyPilot/);
         const config=await (await fetch(url+'/api/config')).json();assert.equal(config.desktop,true);
         const send=async endpoint=>assert.equal((await fetch(url+'/api/desktop/'+endpoint,{method:'POST'})).status,200);
         await send('heartbeat');
         await send('closing');
         await send('heartbeat'); // reload cancels pending shutdown
         await new Promise(r=>setTimeout(r,180));
         assert.equal((await fetch(url)).status,200);
         connected=true;
         await send('closing');
       }catch(e){child.emit('error',e);}
     },80);
     return child;
   },
   removeProfile:async(p)=>{assert.equal(p,'test-profile');removed=true;}
 });
 assert.ok(connected&&removed);assert.equal(realServer.listening,false);
});
test('desktop startup timeout reports a window that never connects',async()=>{
 const server=http.createServer((req,res)=>res.end('test'));
 await assert.rejects(launchDesktop({
   platform:'win32',locate:async()=>'edge.exe',httpServer:server,attachLifecycle:()=>{},makeProfile:async()=>'test-profile',
   spawnBrowser:()=>{const child=new EventEmitter();setImmediate(()=>child.emit('exit',0,null));return child;},
   lifecycleOptions:{startupTimeoutMs:30},removeProfile:async()=>{}
 }),/не подключилось/);
 assert.equal(server.listening,false);
});
test('heartbeat silence stops a crashed or closed window even without pagehide',async()=>{
 const lifecycle=createDesktopLifecycle({startupTimeoutMs:1000,idleTimeoutMs:25});
 lifecycle.heartbeat();await lifecycle.done;
});
