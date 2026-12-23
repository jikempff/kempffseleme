import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import covers as c, numpy as np, glob, subprocess, io
from PIL import Image,ImageOps,ImageDraw,ImageChops
Q=1200; out=c.S+'/sq2'; os.makedirs(out,exist_ok=True)
def bbox(i,bg='white',t=20):
    return ImageChops.difference(i,Image.new('RGB',i.size,bg)).convert('L').point(lambda v:255 if v>t else 0).getbbox()
def centre(i,pad=.08,bg='white',trim=True):
    if trim: i=i.crop(bbox(i,bg))
    m=round(Q*(1-2*pad)); s=min(m/i.width,m/i.height); i=i.resize((round(i.width*s),round(i.height*s)),Image.LANCZOS)
    o=Image.new('RGB',(Q,Q),bg); o.paste(i,((Q-i.width)//2,(Q-i.height)//2)); return o
def full(k): 
    i=Image.open(glob.glob(c.D+'*'+k+'.*')[0])
    if i.mode!='RGB': i=i.convert('RGBA'); b=Image.new('RGB',i.size,'white'); b.paste(i,mask=i.split()[3]); i=b
    return i
def page(f,pg,r,w):
    x0,y0,x1,y1=r; z=w/(x1-x0); return Image.open(io.BytesIO(subprocess.run(['pdftoppm','-f',str(pg),'-l',str(pg),'-r',str(72*z),'-x',str(round(x0*z)),'-y',str(round(y0*z)),'-W',str(w),'-H',str(round((y1-y0)*z)),'-png',f],capture_output=True).stdout)).convert('RGB')
def house():
    i=full('psi1hz').convert('L').convert('RGB'); k=i.width/1923; d=ImageDraw.Draw(i)
    d.rectangle([707*k,846.5*k,800*k,903*k],fill='white'); d.polygon([(x*k,y*k) for x,y in((798,866),(844.5,877),(844.5,890),(798,881))],fill='white')
    return i.crop([round(v*k) for v in (55,545,1895,1750)])
if __name__=='__main__':
    P='assets/portfolio.pdf'; T=glob.glob(c.D+'*2y0hnh.pdf')[0]
    r={}
    r['travesy']=centre(c.neon(full('9jd0wf'),'9jd0wf'),.09)
    r['morphogenetic-midtown']=centre(c.pdf(16,(238.5,28.5,679.5,298.5),2400,1469),0,trim=False)
    cols=[page(T,p,(248,y0,682,y1),2400) for p,y0,y1 in((4,34,236),(4,246,448),(5,34,236),(5,246,448))]
    rows=[]
    for im in cols:
        w=im.width//4; rows.append([im.crop((j*w+30,0,(j+1)*w-30,im.height)) for j in range(4)])
    for n,row in enumerate(rows): 
        for j,t in enumerate(row): t.save(f'/tmp/t{n}{j}.png')
    i=full('ojhs12'); r['mnau']=i.crop((0,1015,4961,5976)).resize((Q,Q),Image.LANCZOS)
    o=Image.new('RGB',(Q,Q),'white'); hs=[[t.crop(bbox(t)) for t in row] for row in rows]; four=[row[3] for row in hs]; k=min(660/max(t.height for t in four),235/max(t.width for t in four))
    H4=round(max(t.height for t in four)*k); y1=(Q+H4)//2
    for n,t in enumerate(four):
        t=t.resize((round(t.width*k),round(t.height*k)),Image.LANCZOS); o.paste(t,(round(Q/2+(n-1.5)*265-t.width/2),y1-t.height))
    r['scoring-the-sky']=o
    h=house(); h.save(c.D+'houseclean.jpg',quality=93)
    r['uru-uru']=centre(page(P,30,(246,266,418,480),1800),.09)
    r['glasshouse']=c.pdf(31,(238.5,29,679.5,470),Q,Q)
    r['el-pardo']=centre(house(),.06)
    r['asymptotic-gridshells']=c.pdf(17,(239,29,679,469),Q,Q)
    for k,i in r.items(): i.save(f'{out}/{k}.png')
    m=Image.new('RGB',(4*410,2*410),'gray')
    for n,k in enumerate(r): m.paste(r[k].resize((400,400)),((n%4)*410,(n//4)*410))
    m.save('/tmp/c2.png')
    m=Image.new('RGB',(1000,1000),'gray')
    for n in range(4):
        for j in range(4): m.paste(rows[n][j].resize((240,240)),(j*250,n*250))
    m.save('/tmp/tw.png')
