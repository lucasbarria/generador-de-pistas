# Atlas de racimos de hojas de lenga (2x2), RGBA 1024, colores medidos en IMG_7011
import numpy as np
from PIL import Image, ImageDraw
rng=np.random.default_rng(3); S=512
pal=[(118,135,86),(132,150,92),(150,166,104),(140,156,96),(160,176,118),(108,126,72)]
def leaf(d,cx,cy,L,ang,col):
    # hoja ovada con borde dentado (lenga: 2-3.5 cm, dientes dobles)
    pts=[]
    n=18
    for i in range(n+1):
        t=i/n; w=0.42*L*np.sin(np.pi*t)**0.8; tooth=(0.08*L if i%2 else 0)
        pts.append((t*L, w+tooth*np.sin(np.pi*t)))
    pts=pts+[(x,-y) for x,y in reversed(pts)]
    ca,sa=np.cos(ang),np.sin(ang)
    P=[(cx+x*ca-y*sa, cy+x*sa+y*ca) for x,y in pts]
    d.polygon(P,fill=col+(255,))
    d.line([P[0],(cx+L*ca,cy+L*sa)],fill=tuple(int(c*0.75) for c in col)+(255,),width=1)
def cluster(seed):
    r=np.random.default_rng(seed)
    im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    # ramita principal y secundarias (zigzag típico de Nothofagus)
    twigs=[]
    x,y=S*0.5,S*0.97; a=-np.pi/2+r.uniform(-0.3,0.3)
    for k in range(7):
        l=r.uniform(45,65); nx,ny=x+l*np.cos(a),y+l*np.sin(a)
        d.line([(x,y),(nx,ny)],fill=(70,58,46,255),width=3); twigs.append((nx,ny,a))
        a+= (0.35 if k%2 else -0.35)+r.uniform(-0.1,0.1); x,y=nx,ny
        for s in (-1,1):
            if r.random()<0.8:
                b=a+s*r.uniform(0.9,1.4); l2=r.uniform(90,170); ex,ey=x+l2*np.cos(b),y+l2*np.sin(b)
                d.line([(x,y),(ex,ey)],fill=(76,62,48,255),width=2)
                for j in range(int(l2/13)):
                    t=(j+1)/(l2/13+1); px,py=x+(ex-x)*t,y+(ey-y)*t
                    for side in (-1,1):
                        col=pal[r.integers(len(pal))]
                        leaf(d,px,py,r.uniform(10,15),b+side*r.uniform(0.7,1.3),col)
    return im
atlas=Image.new('RGBA',(2*S,2*S),(0,0,0,0))
for i in range(4): atlas.paste(cluster(10+i),((i%2)*S,(i//2)*S))
atlas.save('/mnt/user-data/outputs/arb/lenga_hojas_v2_atlas_2x2.png')
bg=Image.new('RGBA',atlas.size,(200,215,230,255)); bg.alpha_composite(atlas); bg.convert('RGB').resize((600,600)).save('hojas_prev.jpg')
