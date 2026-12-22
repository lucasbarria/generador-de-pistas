"""M7-G (16/12/2026): pedidos de M7-E y M7-F al núcleo de superficie, en LuaJIT 2.1 vía `lupa` con el `ac.*` simulado de M4/E0.
- `marca` puede ser una función (R, d, slot, C) → color (o nil): el color sale de la celda bajo la rueda, no del orden del bucle.
- Cada marca guarda la altura de sus dos extremos: en una cuesta la tira sigue la pendiente.
- C.familia(slot), C.buscar(clave), C.clave(slot) y el aviso `alCargar` al cargar celdas guardadas.
- Barro: marcas de rueda del anillo común con sup.barro.marcas > 0.
Nada de esto es Assetto Corsa."""
from test_m7e0_nucleo_lua import Nucleo, recta, generar, GRAVEL, DT  # noqa: E402

FAM_FN = r'''
FN = { llamadas = 0, conSlot = 0, fam = {}, nulas = 0 }
local F = M7SUP.registrar({ id = 'prueba' })
F.marca = function(R, d, slot, C)
  FN.llamadas = FN.llamadas + 1
  if slot then FN.conSlot = FN.conSlot + 1 FN.fam[C.familia(slot)] = true end
  if FN.devolverNil then FN.nulas = FN.nulas + 1 return nil end
  local c = slot and C.get(slot, 'C') or 0
  return { 0.1 + c, 0.2, 0.3, 0.8 }
end
'''


def test_marca_como_funcion_recibe_la_celda_bajo_la_rueda_y_puede_no_marcar():
    p = Nucleo()
    p.L.execute(FAM_FN)
    p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
    p.recorrer(60, 0, 40, cam=lambda s: s)
    FN = p.G.FN
    assert FN.llamadas > 10 and FN.conSlot == FN.llamadas and FN.fam[9]
    n = p.S.marcasVivas()
    assert n > 10
    # devolviendo nil no se agrega ninguna marca (el anillo no crece), pero las celdas sí cambian
    p.L.execute('FN.devolverNil = true')
    p0 = p.p_de(50.0, 0.75)[0]
    p.recorrer(60, 40, 80, cam=lambda s: s)
    assert p.S.marcasVivas() == n and p.G.FN.nulas > 0
    assert p.p_de(50.0, 0.75)[0] > p0


def test_marca_tabla_sigue_igual_que_en_e0():
    p = Nucleo()  # PRUEBA de E0: marca = { 0.6, 0.55, 0.5, 0.7 }
    p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
    p.recorrer(60, 0, 40, cam=lambda s: s)
    assert p.S.marcasVivas() > 10


def test_marca_con_altura_en_los_dos_extremos_en_una_cuesta():
    p = Nucleo()
    p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
    v, s = 60 / 3.6, 0.0
    while s < 40:  # cuesta del 10 %: y = 100 + 0,1·x
        p.G.ponerAuto(0, s, 0.0, 0.0, 60, 100 + 0.1 * s)
        for w in range(4):
            p.G.CARS[0].wheels[w].surfaceSectionIndex = GRAVEL
        p.paso()
        s += v * DT
    n = p.S.marcasVivas()
    assert n > 10
    difs = []
    for i in range(1, n + 1):
        y1, y2 = p.S.marcaY(i)
        difs.append(y2 - y1)
    # cada tira sube lo mismo que la cuesta entre sus dos contactos (≥ 0,5 m → ≥ 5 cm), nunca horizontal
    assert all(d > 0.04 for d in difs), difs[:5]


def test_familia_buscar_clave_y_aviso_al_cargar_celdas_guardadas():
    cfg = {'persistenciaSuperficie': 1}
    a = Nucleo(cfg=cfg)
    a.recorrer(60, 0, 30)
    a.S.guardarTodo()
    store = {k: v for k, v in a.store.items() if str(k).startswith('m7s_') and v}
    assert store, 'se guardó algo'
    b = Nucleo(cfg=cfg, store=store)
    # la familia de prueba se registra después del script: lo guardado quedó esperando (GUARD); al cargar el sector, aviso por celda
    b.L.execute(r'''
CARG = { n = 0, ok = 0 }
local F = M7SUP.registrar({ id = 'prueba' })
F.alCargar = function(slot, C)
  CARG.n = CARG.n + 1
  if C.familia(slot) == 9 and C.buscar(C.clave(slot)) == slot then CARG.ok = CARG.ok + 1 end
end
for sec = 0, 5 do M7SUP.cargarSector(sec) end
''')
    assert b.G.CARG.n > 0 and b.G.CARG.ok == b.G.CARG.n
    # lo cargado es lo mismo que había (pasadas)
    for x in (5.0, 15.0, 25.0):
        assert b.p_de(x, 0.75)[0] == a.p_de(x, 0.75)[0] > 0


def test_barro_deja_marcas_solo_con_marcas_mayor_que_cero():
    def correr(marcas):
        s = recta(familias=('barro',))
        s['secciones'] = ['ROAD', 'MUD']
        s['barro'] = {'marcas': marcas}
        p = Nucleo(sup=s, prueba=False)
        p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
        p.recorrer(60, 0, 40, sec=1, cam=lambda x: x)
        return p
    con, sin = correr(1), correr(0)
    assert con.S.marcasVivas() > 10 and sin.S.marcasVivas() == 0
    assert con.p_de(20.0, 0.75)[0] > 0 and sin.p_de(20.0, 0.75)[0] > 0  # el estado cambia igual
    assert 'marca = { 0.55, 0.45, 0.36, 0.55 }' in generar([], sup={**recta(familias=('barro',)), 'secciones': ['ROAD', 'MUD'], 'barro': {'marcas': 1}}, agua=False)


def test_las_cinco_familias_en_un_solo_script_con_un_auto_que_pasa_por_todas():
    """la pista de prueba integral: tierra, ripio, barro, nieve y hielo juntas (orden de surfaces.ini), sin errores y cada una cambia"""
    s = recta(familias=('tierra', 'ripio', 'barro', 'nieve', 'hielo'))
    s['secciones'] = ['ROAD', 'GRASS', 'KERB', 'SAND', 'CLAY', 'GRAVEL', 'MUD', 'SNOW', 'ICE']
    s['barro'] = {'marcas': 1}
    p = Nucleo(sup=s, prueba=False)
    p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
    tramos = [(4, 0, 30), (5, 30, 60), (6, 60, 90), (7, 90, 120), (8, 120, 150)]
    for sec, x0, x1 in tramos:
        p.recorrer(60, x0, x1, sec=sec, cam=lambda x: x)
    for sec, x0, x1 in tramos:
        P, slot = p.p_de((x0 + x1) / 2, 0.75)
        assert P > 0, sec
        assert p.S.C.familia(slot) == {4: 3, 5: 4, 6: 2, 7: 5, 8: 6}[sec]
    assert not [w for w in p.lista(p.REG.warn) if 'error' in str(w).lower()], p.lista(p.REG.warn)
    d = __import__('json').loads(p.REG.mmf.texto) if p.REG.mmf and p.REG.mmf.texto else None
    if d:
        assert set(d['nucleo']['familias']) >= {'tierra', 'ripio', 'barro', 'nieve', 'hielo'}
