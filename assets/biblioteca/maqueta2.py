import bpy, bmesh, math, random
from mathutils import Vector, Matrix
OUT='/mnt/user-data/outputs/arb/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def mat_img(name,path,alpha=False,rough=0.85):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree
    b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path)
    nt.links.new(t.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough
    if alpha:
        nt.links.new(t.outputs['Alpha'],b.inputs['Alpha'])
        tr=nt.nodes.new('ShaderNodeBsdfTranslucent'); nt.links.new(t.outputs['Color'],tr.inputs['Color'])
        mix=nt.nodes.new('ShaderNodeMixShader'); mix.inputs[0].default_value=0.55
        out=nt.nodes['Material Output']; nt.links.new(b.outputs[0],mix.inputs[1]); nt.links.new(tr.outputs[0],mix.inputs[2]); nt.links.new(mix.outputs[0],out.inputs['Surface'])
        # alfa: mezclar con transparente
        tp=nt.nodes.new('ShaderNodeBsdfTransparent'); m2=nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(t.outputs['Alpha'],m2.inputs[0]); nt.links.new(tp.outputs[0],m2.inputs[1]); nt.links.new(mix.outputs[0],m2.inputs[2]); nt.links.new(m2.outputs[0],out.inputs['Surface'])
    return m
bark=mat_img('lenga_corteza',OUT+'lenga_corteza_v2_albedo.png')
dead=mat_img('lenga_seca',OUT+'lenga_corteza_v2_albedo.png')
leaf=mat_img('lenga_hojas',OUT+'lenga_hojas_v2_atlas_2x2.png',alpha=True,rough=0.6)
def tube(bm,pts,radii,sides,uvh=1.0):
    # tubo a lo largo de pts con UV cilíndrica (U alrededor, V por altura en m)
    uv=bm.loops.layers.uv.verify(); rings=[]; vacc=0
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        a=d.orthogonal().normalized(); b=d.cross(a)
        rings.append([bm.verts.new(p+(a*math.cos(2*math.pi*k/sides)+b*math.sin(2*math.pi*k/sides))*radii[i]) for k in range(sides)])
    vs=[0]
    for i in range(1,len(pts)): vs.append(vs[-1]+(pts[i]-pts[i-1]).length/uvh)
    for i in range(len(pts)-1):
        for k in range(sides):
            k2=(k+1)%sides
            f=bm.faces.new([rings[i][k],rings[i][k2],rings[i+1][k2],rings[i+1][k]])
            us=[k/sides,(k+1)/sides,(k+1)/sides,k/sides]; vv=[vs[i],vs[i],vs[i+1],vs[i+1]]
            for l,u,v in zip(f.loops,us,vv): l[uv].uv=(u,v)
def card(bm,c,size,yaw,pitch,slot):
    uv=bm.loops.layers.uv.verify()
    R=Matrix.Rotation(yaw,4,'Z')@Matrix.Rotation(pitch,4,'X')
    q=[c+(R@Vector((x*size/2,y*size/2,0))) for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))]
    f=bm.faces.new([bm.verts.new(p) for p in q])
    u0=(slot%2)*0.5; v0=(slot//2)*0.5
    for l,(u,v) in zip(f.loops,((u0,v0),(u0+.5,v0),(u0+.5,v0+.5),(u0,v0+.5))): l[uv].uv=(u,v)
def make_tree(seed, loc, muerto=False, hacia_camino=0):
    r=random.Random(seed); H=r.uniform(6,14); dens=0 if muerto else r.uniform(0.3,0.95); R0=r.uniform(0.045,0.085)
    bmT=bmesh.new(); bmD=bmesh.new(); bmL=bmesh.new()
    lean=Vector((r.uniform(-.22,-.05),r.uniform(-.06,.06),0)); bamp=r.uniform(-.25,.25); jit=[Vector((r.uniform(-.03,.03),r.uniform(-.03,.03),0)) for _ in range(12)]
    N=10; pts=[]; rad=[]
    for i in range(N+1):
        f=i/N; bend=math.sin(f*math.pi)*bamp
        pts.append(Vector(loc)+Vector((0,0,H*f))+lean*H*f*f+Vector((bend,bend*.5,0))+jit[i])
        rad.append(R0*(1-0.85*f)+0.012+ (0.02 if i==0 else 0))
    tube(bmT,pts,rad,10,uvh=0.8)
    def at(f):
        x=f*N; i=min(N-1,int(x)); u=x-i; return pts[i].lerp(pts[i+1],u)
    # ramas secas bajas (típicas del renoval): cortas, quebradas, hacia arriba
    for k in range(r.randint(3,8)):
        f=r.uniform(0.12,0.6); s=at(f); az=r.uniform(0,2*math.pi); el=r.uniform(0.0,0.8); L=r.uniform(0.25,1.0)
        d=Vector((math.cos(az)*math.cos(el),math.sin(az)*math.cos(el),math.sin(el)))
        kink=Vector((r.uniform(-.15,.15),r.uniform(-.15,.15),r.uniform(-.2,.05)))
        tube(bmD,[s,s+d*L*0.5+kink*L,s+d*L+kink*L*1.5],[0.012,0.007,0.003],4,uvh=0.5)
    # copa: ramas vivas en el tercio superior, con racimos en pisos casi horizontales
    for k in range(r.randint(10,15)):
        f=r.uniform(0.62,0.97); s=at(f); az=k*2.4+r.uniform(-.4,.4); el=r.uniform(0.15,0.6); L=r.uniform(1.6,3.2)*(1.25-f)
        L=max(L,1.0)
        d=Vector((math.cos(az)*math.cos(el),math.sin(az)*math.cos(el),math.sin(el)))
        e=s+d*L; tube(bmT,[s,s.lerp(e,.5)+Vector((0,0,.1)),e],[0.035,0.02,0.006],6,uvh=0.8)
        for j in range(int(r.randint(14,20)*dens)):
            c=s.lerp(e,r.uniform(0.2,1.1))+Vector((r.uniform(-1.1,1.1),r.uniform(-1.1,1.1),r.uniform(-.5,.7)))
            card(bmL,c,r.uniform(0.7,1.2),az+r.uniform(-.8,.8),r.uniform(0.15,0.6),r.randint(0,3))
    # ramas bajas que se meten sobre la cuneta / el camino (se pueden rozar con el auto)
    for k in range(hacia_camino):
        f=r.uniform(0.1,0.3); s0=at(f); az=math.pi+r.uniform(-0.5,0.5); el=r.uniform(-0.15,0.25); L=r.uniform(1.5,3.2)
        d=Vector((math.cos(az)*math.cos(el),math.sin(az)*math.cos(el),math.sin(el)))
        sag=Vector((0,0,-0.25*L))
        P=[s0]
        for t in (0.3,0.55,0.8,1.0):
            P.append(s0+d*L*t+sag*t*t+Vector((r.uniform(-.12,.12),r.uniform(-.12,.12),r.uniform(-.1,.1))))
        tube(bmT,P,[0.03,0.022,0.015,0.009,0.004],5,uvh=0.8)
        m=P[2]; e=P[-1]
        for q in P[1:4]:  # ramitas secundarias
            if r.random()<0.7:
                b=az+r.choice([-1,1])*r.uniform(0.5,1.1); q2=q+Vector((math.cos(b),math.sin(b),r.uniform(-.1,.3)))*r.uniform(0.3,0.8)
                tube(bmT,[q,q2],[0.008,0.003],4,uvh=0.5)
        if not muerto:
            for j in range(r.randint(3,6)):
                c=m.lerp(e,r.uniform(0,1.1))+Vector((r.uniform(-.3,.3),r.uniform(-.3,.3),r.uniform(-.1,.2)))
                card(bmL,c,r.uniform(0.5,0.9),az+r.uniform(-.8,.8),r.uniform(0.1,0.5),r.randint(0,3))
    # punta
    for j in range(0 if muerto else 5):
        c=pts[-1]+Vector((r.uniform(-.4,.4),r.uniform(-.4,.4),r.uniform(-.6,.2)))
        card(bmL,c,r.uniform(0.6,0.9),r.uniform(0,6.3),r.uniform(0.2,0.8),r.randint(0,3))
    objs=[]
    for nm,bm,m in (('tronco',bmT,dead if muerto else bark),('ramas_secas',bmD,dead),('hojas',bmL,leaf)):
        me=bpy.data.meshes.new(f'L_REN_{seed}_{nm}'); bm.to_mesh(me); bm.free()
        o=bpy.data.objects.new(me.name,me); o.data.materials.append(m); sc.collection.objects.link(o); objs.append(o)
    return objs

import math
rnd=random.Random(5)
# --- sección transversal según SPEC_CORDON_TRIANGULAR (lado derecho), tramo de 40 m ---
prof=[(0.0,0.0,'camino'),(0.6,-0.024,'cordon'),(1.2,-0.05,'cordon'),(1.76,0.345,'cordon'),(2.3,-0.06,'cordon'),(3.0,-0.075,'pasto'),(14.0,0.1,'pasto')]
NY=161; L=40.0
def mk_strip(name, i0, i1, mat, uvs):
    bm=bmesh.new(); uv=bm.loops.layers.uv.verify(); grid=[]
    for j in range(NY):
        y=L*j/(NY-1); row=[]
        cut = 0.25 if (math.sin(y*0.37)+math.sin(y*0.91))>1.3 else 1.0   # cortes del cordón
        for k in range(i0,i1+1):
            e,h,_=prof[k]
            if k==3: h=h*cut+0.06*math.sin(y*2.7+rnd.random())*cut
            e+=0.08*math.sin(y*0.8+k)
            row.append(bm.verts.new((4.0+e, y, h + (0.03*rnd.uniform(-1,1) if 0<k<6 else 0))))
        grid.append(row)
    for j in range(NY-1):
        for k in range(i1-i0):
            f=bm.faces.new([grid[j][k],grid[j][k+1],grid[j+1][k+1],grid[j+1][k]])
            for l,(dj,dk) in zip(f.loops,((0,0),(0,1),(1,1),(1,0))):
                v=l.vert.co; l[uv].uv=(v.x/uvs, v.y/uvs)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); o.data.materials.append(mat); sc.collection.objects.link(o); return o
cordon=mat_img('cordon',OUT+'cordon_ripio_7040_albedo.png'); pasto=mat_img('pasto',OUT+'pasto_verde_7022_albedo.png'); camino=mat_img('camino',OUT+'cordon_ripio_7040_albedo.png'); roca=mat_img('roca',OUT+'roca_piedra_grande_7006_albedo.png',rough=0.9)
mk_strip('cordon',0,5,cordon,1.5); mk_strip('pasto',5,6,pasto,2.0)
# camino: plano 8 m de ancho a la izquierda
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,L/2,0)); g=bpy.context.object; g.scale=(8.3,L,1); g.data.materials.append(camino)
for l in g.data.uv_layers.active.data: l.uv=(l.uv[0]*5,l.uv[1]*25)
# piedras al pie del cordón (icosfera deformada, aplastada, semienterrada)
for i in range(22):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1); o=bpy.context.object
    s=rnd.uniform(0.05,0.3) if i<18 else rnd.uniform(0.25,0.4)
    for v in o.data.vertices: v.co*= (1+rnd.uniform(-.25,.25))
    o.scale=(s*rnd.uniform(1,1.5),s*rnd.uniform(1,1.4),s*rnd.uniform(.45,.75))
    side=rnd.choice([1.15,2.45,2.6])
    o.location=(4.0+side+rnd.uniform(-.15,.15), rnd.uniform(1,L-1), (0.05 if side>2 else -0.02)); o.rotation_euler=(0,0,rnd.uniform(0,6.3))
    o.data.materials.append(roca); bpy.ops.object.shade_smooth()
# bosque detrás (renoval v4) desde x=7.5
allobjs=[]
pos=[]
while len(pos)<60:
    x=rnd.uniform(6.3,11.5); y=rnd.uniform(-2,42)
    if all((x-a)**2+(y-b)**2>1.3**2 for a,b in pos): pos.append((x,y))
k=0
for x,y in pos:
    r2=random.Random(800+k); n=r2.choice([1,2,2,3,4])
    for t in range(n):
        a=r2.uniform(0,6.28); d=r2.uniform(0.15,0.6)
        allobjs+=make_tree(8000+k*10+t,(x+math.cos(a)*d,y+math.sin(a)*d,0.05),muerto=r2.random()<0.12,hacia_camino=(r2.choice([0,1,2]) if x<7.8 else 0))
    k+=1
# --- sotobosque: maraña de ramas secas finas entre los troncos (0-2 m), densa junto al cordón ---
bmS=bmesh.new()
for i in range(2500):
    x=rnd.uniform(6.2,10.5); y=rnd.uniform(0,L)
    if rnd.random()< (x-6.2)/6: continue   # más denso cerca del borde
    p=Vector((x,y,rnd.uniform(0.0,0.4)))
    az=rnd.uniform(0,6.28); el=rnd.uniform(-0.2,1.1); Lb=rnd.uniform(0.4,1.8)
    d=Vector((math.cos(az)*math.cos(el),math.sin(az)*math.cos(el),math.sin(el)))
    k=Vector((rnd.uniform(-.15,.15),rnd.uniform(-.15,.15),rnd.uniform(-.15,.1)))
    tube(bmS,[p,p+d*Lb*0.5+k*Lb,p+d*Lb+k*Lb*1.6],[0.02,0.012,0.004],4,uvh=0.5)
me=bpy.data.meshes.new('sotobosque'); bmS.to_mesh(me); bmS.free(); o=bpy.data.objects.new('sotobosque',me); o.data.materials.append(dead); sc.collection.objects.link(o)
# hojarasca oscura bajo el bosque
bpy.ops.mesh.primitive_plane_add(size=1,location=(10.5,L/2,0.02)); hb=bpy.context.object; hb.scale=(9,L,1)
hb.data.materials.append(mat_img('hojarasca',OUT+'suelo_bosque_hojarasca_albedo.png'))
for l in hb.data.uv_layers.active.data: l.uv=(l.uv[0]*4,l.uv[1]*18)
# piedras grandes sobre la cara interior del cordón
for i in range(14):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1); o=bpy.context.object
    for v in o.data.vertices: v.co*=(1+rnd.uniform(-.25,.25))
    s=rnd.uniform(0.15,0.32); o.scale=(s*rnd.uniform(1,1.5),s*rnd.uniform(1,1.4),s*rnd.uniform(.5,.8))
    e=rnd.uniform(1.3,1.7); h=-0.05+(e-1.2)/(1.76-1.2)*0.39
    o.location=(4.0+e, rnd.uniform(1,L-1), h+0.06); o.rotation_euler=(rnd.uniform(-.3,.3),rnd.uniform(-.3,.3),rnd.uniform(0,6.3))
    o.data.materials.append(roca); bpy.ops.object.shade_smooth()

w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.80,0.83,0.86,1); bg.inputs[1].default_value=1.6
sun=bpy.data.lights.new('sol','SUN'); sun.energy=2.0; so=bpy.data.objects.new('sol',sun); so.rotation_euler=(math.radians(50),0,math.radians(-50)); sc.collection.objects.link(so)
cam=bpy.data.cameras.new('cam'); cam.lens=18; cam.sensor_fit='VERTICAL'; co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(2.3,1.0,1.4); co.rotation_euler=(math.radians(76),0,math.radians(-30))
sc.render.engine='CYCLES'; sc.cycles.samples=48; sc.render.resolution_x=600; sc.render.resolution_y=800
sc.render.filepath=OUT+'MAQUETA_borde_v2.png'; bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT+'MAQUETA_borde_v2.blend')
