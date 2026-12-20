"""Convert a small freestanding x64 launcher object from ELF to COFF."""
import struct,sys,pathlib
P=struct.pack; U=struct.unpack_from
data=pathlib.Path(sys.argv[1]).read_bytes()
assert data[:6]==b'\x7fELF\x02\x01'
sho=U('<Q',data,40)[0]; shsize,shnum,shstr=U('<HHH',data,58)
sections=[U('<IIQQQQIIQQ',data,sho+i*shsize) for i in range(shnum)]
def slice_sec(i):
 s=sections[i];return data[s[4]:s[4]+s[5]]
def cstr(d,i):return d[i:d.index(b'\0',i)].decode()
names=[cstr(slice_sec(shstr),s[0]) for s in sections]
selected=[i for i,s in enumerate(sections) if s[2]&2 and s[1] in (1,8) and s[5]>0]
mapping={i:j+1 for j,i in enumerate(selected)}
strtable=bytearray(b'\0'*4)
def str_off(s):
 o=len(strtable);strtable.extend(s.encode()+b'\0');return o
def symname(s):
 x=s.encode();return x.ljust(8,b'\0') if len(x)<=8 else P('<II',0,str_off(s))
sym_idx=names.index('.symtab');sym_sec=sections[sym_idx];strings=slice_sec(sym_sec[6]);symdata=slice_sec(sym_idx)
syms=[];symmap={}
for i in range(len(symdata)//24):
 name,info,other,shndx,val,size=U('<IBBHQQ',symdata,24*i)
 if i==0 or info&15==4:continue
 if shndx!=0 and shndx not in mapping:continue
 nm=names[shndx] if info&15==3 else cstr(strings,name)
 symmap[i]=len(syms)
 syms.append(symname(nm)+P('<IhHBB',val,mapping.get(shndx,0),0,3 if info>>4==0 else 2,0))
payloads=[];rels={i:[] for i in selected}
for i in selected:payloads.append(bytearray(slice_sec(i)) if sections[i][1]!=8 else bytearray())
for i,s in enumerate(sections):
 if s[1]!=4 or s[7] not in mapping:continue
 target=s[7];raw=payloads[mapping[target]-1]
 for off in range(0,s[5],24):
  position,info,addend=U('<QQq',slice_sec(i),off);kind=info&0xffffffff;sym=info>>32
  assert kind in (2,4),kind
  struct.pack_into('<i',raw,position,addend+4)
  rels[target].append(P('<IIH',position,symmap[sym],4))
headers=[];body=bytearray();base=20+40*len(selected)
for j,i in enumerate(selected):
 s=sections[i];raw=payloads[j];rs=b''.join(rels[i]);n=names[i]
 nm='.rdata' if n.startswith('.rodata') else n
 if nm=='.rdata':nm='.rdata'+str(j)
 name=nm.encode().ljust(8,b'\0')
 assert len(name)==8
 rawptr=base+len(body) if raw else 0;body.extend(raw)
 relptr=base+len(body) if rs else 0;body.extend(rs)
 align=max(1,s[8]).bit_length()
 flags=(0x60000020 if n=='.text' else 0xc0000080 if s[1]==8 else 0xc0000040 if s[2]&1 else 0x40000040)|(align<<20)
 headers.append(name+P('<IIIIIIHHI',0,0,s[5],rawptr,relptr,0,len(rels[i]),0,flags))
symptr=base+len(body);struct.pack_into('<I',strtable,0,len(strtable))
hdr=P('<HHIIIHH',0x8664,len(selected),0,symptr,len(syms),0,0)
pathlib.Path(sys.argv[2]).write_bytes(hdr+b''.join(headers)+body+b''.join(syms)+strtable)
