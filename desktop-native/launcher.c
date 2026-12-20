/* StudyPilot native Windows x64 GUI launcher, no C runtime required.
   Starts the companion desktop.mjs with the installed Node.js and hides its console. */
typedef unsigned short WCHAR;
typedef unsigned long long ULONG_PTR;
typedef unsigned int DWORD;
typedef int BOOL;
typedef unsigned short WORD;
typedef unsigned char BYTE;
typedef void *HANDLE;
typedef const WCHAR *LPCWSTR;
typedef WCHAR *LPWSTR;
typedef struct {
 DWORD cb; LPWSTR lpReserved,lpDesktop,lpTitle;
 DWORD dwX,dwY,dwXSize,dwYSize,dwXCountChars,dwYCountChars,dwFillAttribute,dwFlags;
 WORD wShowWindow,cbReserved2; BYTE *lpReserved2; HANDLE hStdInput,hStdOutput,hStdError;
} STARTUPINFOW;
typedef struct {HANDLE hProcess,hThread;DWORD dwProcessId,dwThreadId;} PROCESS_INFORMATION;
extern DWORD GetModuleFileNameW(HANDLE,LPWSTR,DWORD);
extern DWORD SearchPathW(LPCWSTR,LPCWSTR,LPCWSTR,DWORD,LPWSTR,LPWSTR*);
extern DWORD GetFileAttributesW(LPCWSTR);
extern BOOL CreateProcessW(LPCWSTR,LPWSTR,void*,void*,BOOL,DWORD,void*,LPCWSTR,STARTUPINFOW*,PROCESS_INFORMATION*);
extern DWORD WaitForSingleObject(HANDLE,DWORD);
extern BOOL CloseHandle(HANDLE);
extern BOOL GetExitCodeProcess(HANDLE,DWORD*);
extern void ExitProcess(DWORD) __attribute__((noreturn));
extern int MessageBoxW(HANDLE,LPCWSTR,LPCWSTR,unsigned int);
#define W(s) ((const WCHAR*)L##s)
#define CAP 32768
static WCHAR root[CAP],node[CAP],script[CAP],cmd[CAP];
static STARTUPINFOW si;
static PROCESS_INFORMATION pi;
static unsigned int len(const WCHAR *s){unsigned int n=0;while(s[n])++n;return n;}
static BOOL append(WCHAR *dest,const WCHAR *src){
 unsigned int p=len(dest),n=len(src);
 if(p+n>=CAP)return 0;
 for(unsigned int i=0;i<=n;i++)dest[p+i]=src[i];
 return 1;
}
static void fail(const WCHAR *msg){MessageBoxW(0,msg,W("StudyPilot"),0x10);ExitProcess(1);}
void entry(void){
 DWORD n=GetModuleFileNameW(0,root,CAP);
 if(!n||n>=CAP-1)fail(W("Не удалось найти папку StudyPilot."));
 while(n>0&&root[n-1]!=92&&root[n-1]!=47)n--;
 if(!n)fail(W("Не удалось найти папку StudyPilot."));
 root[n]=0;
 if(!append(script,root)||!append(script,W("src\\desktop.mjs")))fail(W("Слишком длинный путь к приложению."));
 if(GetFileAttributesW(script)==0xffffffffu)fail(W("Распакуйте весь архив StudyPilot. Не перемещайте StudyPilot.exe отдельно от папок src и web."));
 n=SearchPathW(0,W("node.exe"),0,CAP,node,0);
 if(!n||n>=CAP)fail(W("Node.js не найден. Установите Node.js 22 или новее и перезапустите StudyPilot."));
 if(!append(cmd,W("\""))||!append(cmd,node)||!append(cmd,W("\" \""))||!append(cmd,script)||!append(cmd,W("\"")))fail(W("Слишком длинный путь к приложению."));
 si.cb=sizeof(si);
 if(!CreateProcessW(node,cmd,0,0,0,0x08000000u,0,root,&si,&pi))fail(W("Не удалось запустить Node.js."));
 CloseHandle(pi.hThread);
 WaitForSingleObject(pi.hProcess,0xffffffffu);
 DWORD code=1;
 GetExitCodeProcess(pi.hProcess,&code);
 CloseHandle(pi.hProcess);
 if(code!=0)fail(W("Не удалось запустить StudyPilot. Проверьте файл desktop-error.log и наличие Microsoft Edge или Google Chrome."));
 ExitProcess(0);
}
