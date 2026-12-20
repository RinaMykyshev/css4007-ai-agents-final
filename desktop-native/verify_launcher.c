/* Linux verification harness: map the generated PE and inject fake Win32 APIs.
   This checks the executable's actual x64 ABI, arguments and control flow.
   It is not a substitute for launching on Windows. */
#define _GNU_SOURCE
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
typedef uint16_t W;
#define M __attribute__((ms_abi))
static int created,waited,closed;
static int eq(const W*s,const char*t){while(*t&&*s==(unsigned char)*t){s++;t++;}return *s==0&&*t==0;}
static unsigned copy(W*s,const char*t){unsigned i=0;while(t[i]){s[i]=(uint8_t)t[i];i++;}s[i]=0;return i;}
static unsigned M module(void*a,W*b,unsigned n){assert(!a&&n==32768);return copy(b,"C:\\Users\\Test User\\StudyPilot\\StudyPilot.exe");}
static unsigned M search(const W*a,const W*b,const W*c,unsigned n,W*out,W**f){assert(!a&&!c&&!f&&n==32768&&eq(b,"node.exe"));return copy(out,"C:\\Program Files\\nodejs\\node.exe");}
static unsigned M attrs(const W*p){assert(eq(p,"C:\\Users\\Test User\\StudyPilot\\src\\desktop.mjs"));return 0x20;}
typedef struct {void*p,*t;unsigned pid,tid;} PI;
static int M create(const W*exe,W*cmd,void*a,void*b,int inherit,unsigned flags,void*env,const W*root,void*si,PI*pi){
 assert(eq(exe,"C:\\Program Files\\nodejs\\node.exe"));
 assert(eq(cmd,"\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\Users\\Test User\\StudyPilot\\src\\desktop.mjs\""));
 assert(!a&&!b&&!inherit&&!env&&flags==0x08000000u&&eq(root,"C:\\Users\\Test User\\StudyPilot\\"));
 assert(*(unsigned*)si==104);pi->p=(void*)0x111;pi->t=(void*)0x222;created=1;return 1;
}
static unsigned M waitp(void*h,unsigned ms){assert(h==(void*)0x111&&ms==0xffffffff);waited=1;return 0;}
static int M closeh(void*h){assert(h==(closed?(void*)0x111:(void*)0x222));closed++;return 1;}
static int M getexit(void*h,unsigned*out){assert(h==(void*)0x111);*out=0;return 1;}
static void M __attribute__((noreturn)) exitp(unsigned status){assert(status==0&&created&&waited&&closed==2);puts("PE launcher path/ABI/hidden-process lifecycle verified.");exit(0);}
static int M msg(void*a,const W*b,const W*c,unsigned d){(void)a;(void)b;(void)c;(void)d;assert(!"unexpected MessageBox");return 0;}
static uint16_t r16(const uint8_t*p){uint16_t n;memcpy(&n,p,2);return n;}
static uint32_t r32(const uint8_t*p){uint32_t n;memcpy(&n,p,4);return n;}
static uint64_t r64(const uint8_t*p){uint64_t n;memcpy(&n,p,8);return n;}
static void w64(uint8_t*p,uint64_t n){memcpy(p,&n,8);}
static void *lookup(const char*n){
 #define FN(sym,fn) if(!strcmp(n,sym))return (void*)(fn);
 FN("GetModuleFileNameW",module) FN("SearchPathW",search) FN("GetFileAttributesW",attrs) FN("CreateProcessW",create)
 FN("WaitForSingleObject",waitp) FN("CloseHandle",closeh) FN("GetExitCodeProcess",getexit) FN("ExitProcess",exitp) FN("MessageBoxW",msg)
 assert(!"unexpected imported name");return 0;
}
int main(int argc,char**argv){
 assert(argc==2);FILE*f=fopen(argv[1],"rb");assert(f);fseek(f,0,SEEK_END);long size=ftell(f);rewind(f);uint8_t*file=malloc(size);assert(fread(file,1,size,f)==(size_t)size);fclose(f);
 uint32_t off=r32(file+0x3c);assert(!memcmp(file+off,"PE\0\0",4));uint8_t*coff=file+off+4,*opt=coff+20;assert(r16(coff)==0x8664&&r16(opt)==0x20b&&r16(opt+68)==2);
 unsigned image_size=r32(opt+56);uint8_t*mem=mmap(0,image_size,PROT_READ|PROT_WRITE|PROT_EXEC,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);assert(mem!=MAP_FAILED);
 uint8_t*sec=opt+r16(coff+16);for(int i=0;i<r16(coff+2);i++,sec+=40){unsigned va=r32(sec+12),rs=r32(sec+16),rp=r32(sec+20);if(rs&&rp){assert((size_t)rp+rs<=(size_t)size&&va+rs<=image_size);memcpy(mem+va,file+rp,rs);}}
 uint8_t*desc=mem+r32(opt+120);for(;r32(desc+12);desc+=20){uint8_t*ilt=mem+r32(desc),*iat=mem+r32(desc+16);for(;r64(ilt);ilt+=8,iat+=8){const char*n=(const char*)(mem+r64(ilt)+2);w64(iat,(uint64_t)lookup(n));}}
 void (M *entry)(void)=(void*)(mem+r32(opt+16));entry();assert(!"entry returned");
}
