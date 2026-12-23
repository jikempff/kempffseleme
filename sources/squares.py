import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import covers as c, glob
from PIL import Image,ImageOps,ImageDraw,ImageFont
Q=1200
# horizontal focus of the 4:3 options when cut to a square
fx={'scoring-the-sky-B':.5,'vertical-village-A':.45,'vertical-village-B':.75,'vertical-village-C':.5,'morphogenetic-midtown-A':.45,'morphogenetic-midtown-C':.45,'iberian-pavilion-A':.62,'iberian-pavilion-B':.6,'el-pardo-A':.35,'el-pardo-B':.55,'el-pardo-C':.6,'uru-uru-A':.4,'uru-uru-B':.42,'uru-uru-C':.42,'eixo-atlantico-B':.3,'eixo-atlantico-C':.35,'travesy-A':.35,'travesy-B':.35,'travesy-C':.35,'glasshouse-A':.45,'glasshouse-C':.45,'mnau-A':.5,'mnau-C':.5,'super-man-B':.4,'super-man-C':.6,'glasshouse-B':.9}
c.W=c.H=Q; os.makedirs(c.S+'/sq',exist_ok=True); rows=[]
for slug,_ in c.C:
    r=[]
    for l in 'ABC':
        k=f'{slug}-{l}'
        if k=='scoring-the-sky-A': i=c.sky()
        elif k=='super-man-A': i=c.img('p239i0',.51,.5,1.22,w=Q,h=Q)
        else: i=ImageOps.fit(Image.open(f'{c.O}/{k}.png').convert('RGB'),(Q,Q),Image.LANCZOS,centering=(fx.get(k,.5),.5))
        i.save(f'{c.S}/sq/{k}.webp','WEBP',quality=82,method=6); r.append(i)
    rows.append((slug,r))
f=ImageFont.truetype(glob.glob('/usr/share/fonts/**/*Sans-Bold.ttf',recursive=True)[0],18)
# 13 projects, two blocks side by side
w=250; m=Image.new('RGB',(2*(3*(w+8)+30)+10,7*(w+38)+10),'white'); d=ImageDraw.Draw(m)
for n,(s,r) in enumerate(rows):
    X=10+(n//7)*(3*(w+8)+40); Y=(n%7)*(w+38)
    for x,i in enumerate(r): d.text((X+x*(w+8),Y+8),(s+' ' if x==0 else '')+'ABC'[x],fill='black',font=f); m.paste(i.resize((w,w),Image.LANCZOS),(X+x*(w+8),Y+32))
m.save(c.S+'/cover-options.png')
