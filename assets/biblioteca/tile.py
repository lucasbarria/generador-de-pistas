import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel
def flatten(a, sig):
    # quitar sombreado de baja frecuencia (cilindro, luz) manteniendo color medio
    lum=a.mean(2,keepdims=True)
    low=gaussian_filter(lum,(sig,sig,0))
    m=lum.mean()
    return np.clip(a*(m/(low+1e-3)),0,255)
def mincut_v(e):
    # e: HxW error, devuelve columna de corte por fila (camino mínimo vertical)
    H,W=e.shape; c=e.copy(); back=np.zeros((H,W),int)
    for i in range(1,H):
        for j in range(W):
            lo=max(0,j-1); hi=min(W,j+2); k=lo+np.argmin(c[i-1,lo:hi]); back[i,j]=k; c[i,j]+=c[i-1,k]
    path=np.zeros(H,int); path[-1]=np.argmin(c[-1])
    for i in range(H-1,0,-1): path[i-1]=back[i,path[i]]
    return path
def tile_h(a, ov):
    # hace periódica en X: superpone la franja final sobre el comienzo con costura de corte mínimo
    H,W,_=a.shape; L=a[:, :ov]; R=a[:, W-ov:]
    e=((L-R)**2).sum(2); p=mincut_v(e)
    out=a[:, :W-ov].copy()
    blend=np.empty_like(L)
    for i in range(H):
        blend[i,:p[i]]=R[i,:p[i]]; blend[i,p[i]:]=L[i,p[i]:]
    out[:, :ov]=blend
    return out
def tile_v(a, ov):
    return tile_h(a.transpose(1,0,2),ov).transpose(1,0,2)
def normal_from(a, strength=2.0):
    h=gaussian_filter(a.mean(2)/255.0,1.0)
    dx=sobel(h,1,mode='wrap'); dy=sobel(h,0,mode='wrap')
    n=np.dstack([-dx*strength,-dy*strength,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    return ((n*0.5+0.5)*255).astype(np.uint8)
