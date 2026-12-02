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
# ÑIRE: arbusto/arbolito 2-6 m, varios tallos retorcidos desde la base, copa irregular y ancha, hojas chicas
def nire(seed, loc):
    r=random.Random(seed); bmT=bmesh.new(); bmL=bmesh.new(); H=r.uniform(2.2,4.5)
    for k in range(r.randint(3,7)):
        az=r.uniform(0,6.28); lean=r.uniform(0.2,0.5); P=[Vector(loc)]
        for t in range(1,6):
            f=t/5; P.append(Vector(loc)+Vector((math.cos(az)*lean*H*f+r.uniform(-.25,.25), math.sin(az)*lean*H*f+r.uniform(-.25,.25), H*f*r.uniform(0.75,1.0))))
        tube(bmT,P,[0.07,0.055,0.04,0.028,0.016,0.006],6,uvh=0.8)
        for q in P[2:]:
            for _ in range(r.randint(1,3)):
                b=r.uniform(0,6.28); q2=q+Vector((math.cos(b),math.sin(b),r.uniform(-.2,.5)))*r.uniform(0.5,1.4)
                tube(bmT,[q,(q+q2)/2+Vector((0,0,r.uniform(-.15,.15))),q2],[0.018,0.01,0.004],4,uvh=0.5)
                for j in range(r.randint(10,16)):
                    c=q.lerp(q2,r.uniform(0.0,1.2))+Vector((r.uniform(-.5,.5),r.uniform(-.5,.5),r.uniform(-.3,.4)))
                    card(bmL,c,r.uniform(0.7,1.2),r.uniform(0,6.3),r.uniform(0.2,1.3),r.randint(0,3))
    out=[]
    for nm,bm,m in (('tallos',bmT,bark),('hojas',bmL,leaf)):
        me=bpy.data.meshes.new(f'NIRE_{seed}_{nm}'); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(me.name,me); o.data.materials.append(m); sc.collection.objects.link(o); out.append(o)
    return out
objs=[]
for i in range(4): objs+=nire(300+i,((i-1.5)*5.5,0,0))
tris=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objs); print('TRIS_TOTAL_4',tris)
bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,0)); g=bpy.context.object
g.data.materials.append(mat_img('suelo',OUT+'cuneta_tierra_ramitas_7013_albedo.png'))
for l in g.data.uv_layers.active.data: l.uv=(l.uv[0]*30,l.uv[1]*30)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.8,0.83,0.86,1); bg.inputs[1].default_value=1.6
sun=bpy.data.lights.new('sol','SUN'); sun.energy=1.8; so=bpy.data.objects.new('sol',sun); so.rotation_euler=(math.radians(45),0,math.radians(30)); sc.collection.objects.link(so)
cam=bpy.data.cameras.new('cam'); cam.lens=30; co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(0,-18,2.5); co.rotation_euler=(math.radians(85),0,0)
sc.render.engine='CYCLES'; sc.cycles.samples=40; sc.render.resolution_x=1000; sc.render.resolution_y=600
sc.render.filepath=OUT+'NIRE_v1_preview.png'; bpy.ops.render.render(write_still=True)
for i,o in enumerate(objs): pass
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.ops.wm.obj_export(filepath=OUT+'NIRE_v1_4variantes.obj',export_selected_objects=True,path_mode='RELATIVE')
