import fs from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { server, setDesktopLifecycle } from './web-server.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const errorFile=path.join(root,'desktop-error.log');
const logFile=path.join(root,'desktop-launch.log');
export function browserCandidates(env=process.env) {
 const roots=[...new Set([env['ProgramFiles(x86)'],env.ProgramFiles,env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean))];
 return [...roots.map(base=>path.join(base,'Microsoft','Edge','Application','msedge.exe')),...roots.map(base=>path.join(base,'Google','Chrome','Application','chrome.exe'))];
}
export async function findBrowser(env=process.env,access=fs.access) {
 for(const file of browserCandidates(env))try{await access(file);return file;}catch{}
 throw new Error('Microsoft Edge или Google Chrome не найден.');
}
export function browserArgs(url,profile) {
 return ['--app='+url,'--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-mode','--disable-extensions','--no-proxy-server','--window-size=1440,920'];
}
// A bootstrap process can exit successfully well before its window opens. Only the
// loaded application page's heartbeat/closing messages determine server lifetime.
export function createDesktopLifecycle({startupTimeoutMs=90000,idleTimeoutMs=180000,closeGraceMs=8000,log=()=>{}}={}) {
 let timer,resolve,reject,opened=false,stopped=false;
 const done=new Promise((res,rej)=>{resolve=res;reject=rej;});
 const finish=(error=null)=>{
   if(stopped)return;
   stopped=true;clearTimeout(timer);
   if(error)reject(error);else resolve();
 };
 const schedule=(ms,callback)=>{clearTimeout(timer);timer=setTimeout(callback,ms);};
 schedule(startupTimeoutMs,()=>finish(Error('Окно не подключилось к локальному серверу. См. desktop-launch.log.')));
 return {
   done,
   heartbeat(){
     if(stopped)return;
     if(!opened){opened=true;log('Окно StudyPilot подключилось.');}
     schedule(idleTimeoutMs,()=>{log('Сигналы окна прекратились.');finish();});
   },
   closing(){
     if(stopped||!opened)return;
     log('Получен сигнал закрытия или перезагрузки окна.');
     schedule(closeGraceMs,()=>finish());
   },
   fail:finish,
   stop:()=>finish(),
 };
}
export async function launchDesktop({
 env=process.env,locate=findBrowser,spawnBrowser=spawn,httpServer=server,attachLifecycle=setDesktopLifecycle,
 makeProfile=fs.mkdtemp,removeProfile=fs.rm,platform=process.platform,log=()=>{},lifecycleOptions={}
}={}) {
 if(platform!=='win32')throw new Error('StudyPilot предназначен для Windows.');
 const browser=await locate(env);
 let child,profile,lifecycle;
 try{
   profile=await makeProfile(path.join(os.tmpdir(),'studypilot-'));
   httpServer.listen(0,'127.0.0.1');
   await once(httpServer,'listening');
   const url='http://127.0.0.1:'+httpServer.address().port;
   log('Локальный сервер запущен: '+url);
   lifecycle=createDesktopLifecycle({...lifecycleOptions,log});
   attachLifecycle(lifecycle);
   try{
     child=spawnBrowser(browser,browserArgs(url,profile),{stdio:'ignore',windowsHide:false,shell:false});
     child.on('error',e=>lifecycle.fail(e));
     child.on('exit',(code,signal)=>log('Процесс запуска браузера завершился: '+(signal??code)+'. Проверка окна продолжается.'));
   }catch(e){lifecycle.fail(e);}
   await lifecycle.done;
   log('Завершение работы StudyPilot.');
 }finally{
   lifecycle?.stop();
   attachLifecycle(null);
   if(httpServer.listening){
     const closed=new Promise(resolve=>httpServer.close(resolve));
     httpServer.closeAllConnections();
     await closed;
   }
   if(profile){try{await removeProfile(profile,{recursive:true,force:true,maxRetries:2,retryDelay:250});}catch{}}
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const log=message=>{try{appendFileSync(logFile,new Date().toISOString()+' '+message+'\n','utf8');}catch{}};
 try{
   await fs.rm(errorFile,{force:true});await fs.rm(logFile,{force:true});
   log('Запуск настольной версии.');
   await launchDesktop({log});
 }catch(e){
   log('Ошибка: '+e.message);
   try{await fs.writeFile(errorFile,new Date().toISOString()+'\n'+e.message+'\n','utf8');}catch{}
   process.exit(1);
 }
 process.exit(0);
}
