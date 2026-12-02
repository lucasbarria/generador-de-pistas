import bpy, bmesh, math, random
from mathutils import Vector, noise
OUT='/mnt/user-data/outputs/arb/'
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def mat(name,path,tint=(1,1,1)):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path)
    # mapeo triplanar (Box) para que no se estire en ninguna cara
    t.projection='BOX'; t.projection_blend=0.3
    tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1.6,1.6,1.6)
    nt.links.new(tc.outputs['Object'],mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'],t.inputs['Vector'])
    mix=nt.nodes.new('ShaderNodeMix'); mix.data_type='RGBA'; mix.blend_type='MULTIPLY'; mix.inputs['Factor'].default_value=1.0
    mix.inputs['B'].default_value=(*tint,1)
    nt.links.new(t.outputs['Color'],mix.inputs['A']); nt.links.new(mix.outputs['Result'],b.inputs['Base Color'])
    b.inputs['Roughness'].default_value=0.92; return m
M={'blanca':mat('roca_blanca',OUT+'roca_piedra_grande_7006_albedo.png'),
   'gris':mat('roca_gris',OUT+'roca_gris_7013_albedo.png'),
   'gris_osc':mat('roca_gris_osc',OUT+'roca_gris_7013_albedo.png',(0.72,0.72,0.70)),
   'ocre':mat('roca_ocre',OUT+'roca_piedra_grande_7006_albedo.png',(0.95,0.88,0.75))}
def piedra(name,seed,size,flat,ang,subdiv,matkey,cuts=0):
    r=random.Random(seed); bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=subdiv,radius=1)
    off=Vector((r.uniform(-50,50),r.uniform(-50,50),r.uniform(-50,50)))
    planes=[(Vector((r.uniform(-1,1),r.uniform(-1,1),r.uniform(-.2,1))).normalized(), r.uniform(0.35,0.65)) for _ in range(cuts)]
    for v in bm.verts:
        p=v.co.copy()
        n=noise.noise(p*1.3+off)*0.25+noise.noise(p*4.0+off)*0.08+noise.noise(p*9.0+off)*0.025
        p=p*(1+n)
        p.z*=flat; p.x*=r.uniform(1.0,1.5) if False else 1
        for nrm,d in planes:   # caras partidas (angulosas)
            dist=p.dot(nrm)-d
            if dist>0: p-=nrm*dist*ang
        v.co=p
    s=size
    for v in bm.verts: v.co=Vector((v.co.x*s*r.uniform(1.0,1.0),v.co.y*s*0.85,v.co.z*s))
    # enterrar: bajar para que ~25% quede bajo tierra
    zmin=min(v.co.z for v in bm.verts); zmax=max(v.co.z for v in bm.verts)
    for v in bm.verts: v.co.z-=zmin+(zmax-zmin)*0.25
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=(ang<0.5)
    o=bpy.data.objects.new(name,me); o.data.materials.append(M[matkey]); sc.collection.objects.link(o); return o
# 5 TIPOS x 3 variantes cada uno
TIPOS=[
 ('P1_bloque_anguloso', dict(size=(0.4,0.65),flat=0.7,ang=1.0,subdiv=3,cuts=8), ['blanca','gris','ocre']),
 ('P2_canto_redondeado',dict(size=(0.15,0.28),flat=0.6,ang=0.0,subdiv=3,cuts=0), ['gris','blanca','gris_osc']),
 ('P3_laja_plana',      dict(size=(0.3,0.5),flat=0.25,ang=1.0,subdiv=3,cuts=5), ['gris','gris_osc','ocre']),
 ('P4_piedra_partida',  dict(size=(0.12,0.22),flat=0.7,ang=1.0,subdiv=2,cuts=6), ['blanca','gris','ocre']),
 ('P5_piedrita',        dict(size=(0.05,0.10),flat=0.65,ang=1.0,subdiv=2,cuts=4), ['gris','blanca','gris_osc']),
]
objs={}; tri={}
for ti,(nm,p,mats) in enumerate(TIPOS):
    for k in range(3):
        r=random.Random(ti*10+k)
        o=piedra(f'{nm}_v{k+1}',ti*10+k,r.uniform(*p['size']),p['flat'],p['ang'],p['subdiv'],mats[k],p['cuts'])
        objs.setdefault(nm,[]).append(o)
        tri[o.name]=sum(len(q.vertices)-2 for q in o.data.polygons)
print('TRIS',tri)
# exportar cada tipo
for nm,lst in objs.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in lst: o.select_set(True)
    bpy.ops.wm.obj_export(filepath=OUT+f'ROCAS_{nm}.obj',export_selected_objects=True,path_mode='RELATIVE')
# lámina de presentación: fila por tipo
for ti,(nm,lst) in enumerate(objs.items()):
    for k,o in enumerate(lst): o.location=(k*1.25-1.25, -ti*0.9+1.6, 0)
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,0,0)); g=bpy.context.object; g.scale=(8,8,1)
gm=bpy.data.materials.new('suelo'); gm.use_nodes=True; tt=gm.node_tree.nodes.new('ShaderNodeTexImage'); tt.image=bpy.data.images.load(OUT+'cuneta_tierra_ramitas_7013_albedo.png')
gm.node_tree.links.new(tt.outputs['Color'],gm.node_tree.nodes['Principled BSDF'].inputs['Base Color']); g.data.materials.append(gm)
for l in g.data.uv_layers.active.data: l.uv=(l.uv[0]*5,l.uv[1]*5)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.8,0.83,0.86,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.4
sun=bpy.data.lights.new('sol','SUN'); sun.energy=2.5; so=bpy.data.objects.new('sol',sun); so.rotation_euler=(math.radians(45),0,math.radians(35)); sc.collection.objects.link(so)
cam=bpy.data.cameras.new('cam'); cam.lens=35; co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(0,-4.6,2.6); co.rotation_euler=(math.radians(58),0,0)
sc.render.engine='CYCLES'; sc.cycles.samples=48; sc.render.resolution_x=1000; sc.render.resolution_y=900
sc.render.filepath=OUT+'ROCAS_5tipos_presentacion.png'; bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT+'ROCAS_5tipos.blend')
