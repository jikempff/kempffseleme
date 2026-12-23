import sys as _s,os as _o; _s.path.insert(0,_o.path.dirname(_o.path.abspath(__file__)))
from neon import neon
import subprocess,io,glob,math,random,os,sys
from PIL import Image,ImageDraw,ImageOps,ImageFont
Image.MAX_IMAGE_PIXELS=None
S=os.path.dirname(os.path.abspath(__file__)); O=S+'/covers'; os.makedirs(O,exist_ok=True)
D='originals/'
W,H=1600,1200
def pdf(pg,r,w=W,h=H,z0=None):
    x0,y0,x1,y1=r; z=w/(x1-x0)
    b=subprocess.run(['pdftoppm','-f',str(pg),'-l',str(pg),'-r',str(72*z),'-x',str(round(x0*z)),'-y',str(round(y0*z)),'-W',str(w),'-H',str(h),'-png','assets/portfolio.pdf'],capture_output=True).stdout
    return Image.open(io.BytesIO(b)).convert('RGB')
def img(k,cx=.5,cy=.5,zoom=1,bg='white',w=W,h=H):
    i=Image.open(glob.glob(D+'*'+k+'.*')[0])
    if i.mode in('RGBA','P','LA'):
        i=i.convert('RGBA'); b=Image.new('RGB',i.size,bg); b.paste(i,mask=i.split()[3]); i=b
    i=neon(i.convert('RGB'),k); s=min(i.width/w,i.height/h)/zoom; cw,ch=w*s,h*s
    x=min(max(cx*i.width-cw/2,0),i.width-cw); y=min(max(cy*i.height-ch/2,0),i.height-ch)
    return i.crop((round(x),round(y),round(x+cw),round(y+ch))).resize((w,h),Image.LANCZOS)
inv=lambda i:ImageOps.invert(ImageOps.grayscale(i)).convert('RGB')
def towers():
    random.seed(1916); k=2; im=Image.new('RGB',(W*k,H*k),'white'); d=ImageDraw.Draw(im)
    hat=Image.new('RGB',im.size,'white'); hd=ImageDraw.Draw(hat)
    for x in range(-H*k,W*k,14): hd.line([(x,H*k),(x+H*k,0)],fill='#0a0a0a',width=4)
    U=30*k; P=lambda x,y,z:(W*k/2+(x-y)*U*.866,H*k*.12+(x+y)*U*.5-z*U)
    def face(pts,h=False):
        if h: m=Image.new('L',im.size,0); ImageDraw.Draw(m).polygon(pts,fill=255); im.paste(hat,mask=m)
        else: d.polygon(pts,fill='white')
        d.line(pts+[pts[0]],fill='#0a0a0a',width=5,joint='curve')
    def box(x0,y0,x1,y1,z0,z1):
        face([P(x0,y1,z0),P(x1,y1,z0),P(x1,y1,z1),P(x0,y1,z1)]); face([P(x1,y0,z0),P(x1,y1,z0),P(x1,y1,z1),P(x1,y0,z1)],True); face([P(x0,y0,z1),P(x1,y0,z1),P(x1,y1,z1),P(x0,y1,z1)])
    N=11; st=5.2
    for s in range(2*N-1):
        for i in range(N):
            j=s-i
            if not 0<=j<N: continue
            x=i*st; y=j*st; w=4.1; z=0; h=random.uniform(2,4.5)
            for t in range(random.choice([2,3,4,5])):
                box(x+t*.42,y+t*.42,x+w-t*.42,y+w-t*.42,z,z+h); z+=h; h=random.uniform(1.2,4)
    return im.resize((W,H),Image.LANCZOS)
def sky():
    # Sky left visible from a Midtown street corner: every building is a stack of setbacks
    random.seed(84); B=[]
    for bx in range(-5,5):
        for by in range(-9,9):
            for lx in range(4):
                X0=bx*280+15+lx*62; Y0=by*80+9; w,l=60,62; z=random.uniform(35,60)
                B.append((X0,Y0,X0+w,Y0+l,z)); 
                for t in range(1,random.choice([2,3,4,6])):
                    z+=random.uniform(18,48); B.append((X0+t*5,Y0+t*5,X0+w-t*5,Y0+l-t*5,z))
    k=2; im=Image.new('RGB',(W*k,H*k),'#0a0a0a'); d=ImageDraw.Draw(im); R=H*k*.5*1.32; pts=[]
    for a in range(0,3600):
        t=math.radians(a/10); dx,dy=math.cos(t),math.sin(t); m=0
        for x0,y0,x1,y1,z in B:
            tx=sorted(((x0-0)/dx,(x1-0)/dx)) if abs(dx)>1e-9 else ((-1e9,1e9) if x0<0<x1 else (1,0)); ty=sorted((y0/dy,y1/dy)) if abs(dy)>1e-9 else ((-1e9,1e9) if y0<0<y1 else (1,0))
            n=max(tx[0],ty[0]); f=min(tx[1],ty[1])
            if f>n and n>0.1: m=max(m,math.atan2(z-1.5,n))
        r=R*(1-m/(math.pi/2)); pts.append((W*k/2+dx*r,H*k/2+dy*r))
    d.polygon(pts,fill='white')
    for q in range(1,9):
        r=R*q/9; m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse([W*k/2-r,H*k/2-r,W*k/2+r,H*k/2+r],outline=255,width=4); im.paste(Image.new('RGB',im.size,'#8a8a8a'),mask=m)
    return im.resize((W,H),Image.LANCZOS)
def duo(i,fg,bg): return ImageOps.colorize(ImageOps.grayscale(i),fg,bg)
C=[
('super-man',['p239i0 .53 .52 1.35','r33vuf',lambda w,h:pdf(10,(303,127,303+h and 511,244) if w>1600 else (312,127,468,244),w,h)]),
('scoring-the-sky',[lambda w,h:sky(),lambda w,h:towers(),lambda w,h:ImageOps.invert(towers())]),
('vertical-village',['038cbm .5 .55 1.25','g7l8qf .62 .5 1','e7p4w3 .62 .75 1.5']),
('morphogenetic-midtown',[lambda w,h:pdf(16,(318,30,672,295.5)),lambda w,h:pdf(16,(390,60,590,210)),lambda w,h:inv(pdf(16,(318,30,672,295.5)))]),
('iberian-pavilion',[lambda w,h:img('ohuxvj').__class__ and tile('ohuxvj',0,.4745),lambda w,h:tile('ohuxvj',.5255,1),'i1mqpp .55 .3 1.7']),
('asymptotic-gridshells',[lambda w,h:pdf(18,(494,312,679,450.75)),lambda w,h:pdf(17,(270,60,640,337.5)),lambda w,h:pdf(19,(558,294.5,674,381.5))]),
('mnau',['67u8dl .59 .5 1.25','ojhs12 .5 .49 1.15',lambda w,h:inv(img('67u8dl',.59,.5,1.25))]),
('casas-vivas',[lambda w,h:pdf(28,(552,146,674,237.5)),lambda w,h:pdf(26,(490,258,672,394.5)),lambda w,h:inv(pdf(28,(552,146,674,237.5)))]),
('el-pardo',[lambda w,h:frac('034x01',(.0337,.4762,.4825,.9512)),lambda w,h:frac('034x01',(.62,.05,.965,.415)),'7urzck .56 .52 1.25']),
('uru-uru',[lambda w,h:pdf(30,(428,66,648,231)),lambda w,h:pdf(30,(265,313,416,426.25)),lambda w,h:inv(pdf(30,(265,313,416,426.25)))]),
('eixo-atlantico',[lambda w,h:img('a9vkun',.42,.5,1.15,'black'),lambda w,h:img('xgim1c',.55,.5,1.3,'black'),lambda w,h:img('w4asgm',.42,.5,1.2,'black')]),
('travesy',[lambda w,h:ImageOps.colorize(ImageOps.grayscale(img('9jd0wf',.5,.22,1)).point(lambda v:0 if 140<v<160 else v),'#0a0a0a','#00ff00'),'9jd0wf .5 .22 1',lambda w,h:inv(img('9jd0wf',.5,.22,1))]),
('glasshouse',[lambda w,h:pdf(31,(400,130,650,317.5)),lambda w,h:pdf(31,(240,95,680,425)),lambda w,h:inv(pdf(31,(400,130,650,317.5)))]),
]
def frac(k,r,w=W,h=H):
    i=Image.open(glob.glob(D+'*'+k+'.*')[0]).convert('RGB'); i=i.crop((round(r[0]*i.width),round(r[1]*i.height),round(r[2]*i.width),round(r[3]*i.height)))
    return ImageOps.fit(i,(w,h),Image.LANCZOS)
def tile(k,a,b): return frac(k,(0,a,1,b))
if __name__=='__main__':
    font=ImageFont.truetype(glob.glob('/usr/share/fonts/**/*Sans-Bold.ttf',recursive=True)[0],20)
    rows=[]
    for slug,opts in C:
        r=[]
        for l,o in zip('ABC',opts):
            w,h=(1920,1080) if slug=='super-man' else (W,H)
            if isinstance(o,str):
                a=o.split(); i=img(a[0],*(float(x) for x in a[1:4]),w=w,h=h)
            elif slug=='super-man': i=pdf(10,(286,127,494,244),w,h)
            else: i=o(w,h)
            i.save(f'{O}/{slug}-{l}.png'); r.append(i)
        rows.append((slug,r))
    for part,rr in enumerate((rows[:7],rows[7:])):
        cw,ch=420,315; m=Image.new('RGB',(3*cw+40,len(rr)*(ch+44)+10),'white'); d=ImageDraw.Draw(m)
        for y,(s,r) in enumerate(rr):
            for x,i in enumerate(r): m.paste(ImageOps.fit(i,(cw,ch)),(10+x*(cw+10),y*(ch+44)+34)); d.text((12+x*(cw+10),y*(ch+44)+8),f"{s}  {'ABC'[x]}",fill='black',font=font)
        m.save(f'{S}/cover-options-{part+1}.png')
