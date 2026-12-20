"""Generate a StudyPilot icon and a Windows COFF icon resource."""
from PIL import Image, ImageDraw
import struct,io,pathlib
P=struct.pack
im=Image.new('RGBA',(256,256),(0,0,0,0));d=ImageDraw.Draw(im)
d.rounded_rectangle((12,12,244,244),radius=62,fill='#665be0')
d.rounded_rectangle((25,25,231,231),radius=51,outline='#887df4',width=3)
d.polygon([(128,42),(148,105),(212,128),(148,151),(128,214),(108,151),(44,128),(108,105)],fill='#ffffff')
d.polygon([(128,77),(138,118),(179,128),(138,138),(128,179),(118,138),(77,128),(118,118)],fill='#665be0')
b=io.BytesIO();im.save(b,format='PNG');png=b.getvalue()
pathlib.Path('icon.png').write_bytes(png)
pathlib.Path('icon.ico').write_bytes(P('<HHH',0,1,1)+P('<BBBBHHII',0,0,0,0,1,32,len(png),22)+png)
# Root type directories, a named icon and group, then language subdirs, data entries.
group=P('<HHH',0,1,1)+P('<BBBBHHIH',0,0,0,0,1,32,len(png),1)
dir_hdr=lambda n:P('<IIHHHH',0,0,0,0,0,n)
entry=lambda ident,off,isdir:P('<II',ident,off|(0x80000000 if isdir else 0))
rs=bytearray(dir_hdr(2)+entry(3,32,True)+entry(14,56,True))
rs.extend(dir_hdr(1)+entry(1,80,True))
rs.extend(dir_hdr(1)+entry(1,104,True))
rs.extend(dir_hdr(1)+entry(1033,128,False))
rs.extend(dir_hdr(1)+entry(1033,144,False))
assert len(rs)==128
rs.extend(P('<IIII',0,len(png),0,0)+P('<IIII',0,len(group),0,0))
assert len(rs)==160
icon_off=len(rs);rs.extend(png)
while len(rs)%4:rs.append(0)
group_off=len(rs);rs.extend(group)
# Data entries contain RVA values fixed by linker.
rel=P('<IIH',128,0,3)+P('<IIH',144,1,3)
base=60;relptr=base+len(rs);symptr=relptr+len(rel)
sym=lambda n,val:n.encode().ljust(8,b'\0')+P('<IhHBB',val,1,0,3,0)
headers=P('<HHIIIHH',0x8664,1,0,symptr,2,0,0)+b'.rsrc\0\0\0'+P('<IIIIIIHHI',0,0,len(rs),base,relptr,0,2,0,0x40300040)
pathlib.Path('icon.o').write_bytes(headers+rs+rel+sym('icondata',icon_off)+sym('grpdata',group_off)+P('<I',4))
