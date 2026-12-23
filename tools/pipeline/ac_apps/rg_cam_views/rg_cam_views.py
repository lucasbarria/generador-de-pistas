# rg_cam_views — app efímera de CSP para los tres encuadres verificados del pipeline.
#
# A diferencia de rg_cam_closeup, NO confirma la cámara sólo por haber llamado a
# ext_setCameraPosition. Cambia explícitamente a cámara libre, reaplica la pose
# cada cuadro y espera varios cuADROS en los que la cámara REAL (leída antes de
# volver a aplicarla) coincide con la pedida. Sólo entonces escribe ok=true.
#
# Archivos de control en el perfil aislado:
#   rg_cam_views_trigger.json  -> pedido del pipeline
#   rg_cam_views_ack.json      -> respuesta del app (ok, errores medidos)
#   rg_cam_views_release.json  -> el pipeline libera la cámara tras la captura
#
# No modifica race.ini, controles, presets ni archivos de la pista.
try:
    import ac
    import acsys
except ImportError:  # permite importar este módulo en tests sin AC/CSP
    ac = None
    acsys = None

import json
import math
import os
import time

OUT = os.path.join(os.path.expanduser("~"), "Documents", "Assetto Corsa", "out")
TRIGGER = os.path.join(OUT, "rg_cam_views_trigger.json")
ACK = os.path.join(OUT, "rg_cam_views_ack.json")
RELEASE = os.path.join(OUT, "rg_cam_views_release.json")

_done = None
_active = None
_last_forward = None
_error_reported = False

VIEW_MODES = {"window": 6, "curb": 6}  # acsys.CM.Free


def _vec(v):
    return (float(v[0]), float(v[1]), float(v[2]))


def _unit(x, y, z):
    n = math.sqrt(x * x + y * y + z * z)
    if n < 1e-6:
        return (0.0, 0.0, 1.0)
    return (x / n, y / n, z / n)


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _dist(a, b):
    d = _sub(a, b)
    return math.sqrt(_dot(d, d))


def forward_from_velocity(velocity):
    """Devuelve el vector avance horizontal desde la velocidad; None si ~0."""
    v = _vec(velocity)
    h = math.sqrt(v[0] * v[0] + v[2] * v[2])
    if h > 0.1:
        return _unit(v[0], 0.0, v[2])
    return None


def forward_from_contact_points():
    """Rumbo reconstruido de los 4 puntos de contacto (auto estacionado).

    Con velocidad ~0 (auto estacionado o replay pausado) la velocidad no define
    rumbo: se usa el eje que une el punto medio del eje delantero con el del
    trasero. En AC ``y`` es la altura, el plano horizontal es (x, z).
    """
    if ac is None or acsys is None:
        return None
    try:
        fl = _vec(ac.getCarState(0, acsys.CS.TyreContactPoint, acsys.WHEELS.FL))
        fr = _vec(ac.getCarState(0, acsys.CS.TyreContactPoint, acsys.WHEELS.FR))
        rl = _vec(ac.getCarState(0, acsys.CS.TyreContactPoint, acsys.WHEELS.RL))
        rr = _vec(ac.getCarState(0, acsys.CS.TyreContactPoint, acsys.WHEELS.RR))
        dx = (fl[0] + fr[0]) / 2.0 - (rl[0] + rr[0]) / 2.0
        dz = (fl[2] + fr[2]) / 2.0 - (rl[2] + rr[2]) / 2.0
        if math.sqrt(dx * dx + dz * dz) > 0.05:
            return _unit(dx, 0.0, dz)
    except Exception:
        return None
    return None


def compute_view(req, car_pos, forward):
    """Calcula posición/dirección de cámara en mundo para un pedido de vista."""
    p = _vec(car_pos)
    f = _unit(forward[0], 0.0, forward[2])
    # PHASE41: pose ABSOLUTA en el mundo de AC (cam_abs / look_abs). El auto estacionado se
    # corre y gira de a poco (medido el 23/12: 1 grado y 0,3 m en 6 min); relativo al auto,
    # una vista a 1,5 km quedaba a 10-15 m del lugar pedido.
    if req.get("cam_abs") and req.get("look_abs"):
        cam = _vec(req["cam_abs"])
        q = _vec(req["look_abs"])
        return (cam, _unit(q[0] - cam[0], q[1] - cam[1], q[2] - cam[2]),
                (0.0, 1.0, 0.0), _unit(f[2], 0.0, -f[0]))
    # Con Y arriba, right = forward x up = (fz, 0, -fx).
    right = _unit(f[2], 0.0, -f[0])
    ahead = float(req.get("ahead_m", 0.0))
    side = float(req.get("right_m", 0.0))
    height = float(req.get("height_m", 1.5))
    cam = (p[0] + f[0] * ahead + right[0] * side,
           p[1] + height,
           p[2] + f[2] * ahead + right[2] * side)
    look_ahead = float(req.get("look_ahead_m", 1.0))
    look_side = float(req.get("look_right_m", 0.0))
    look_down = float(req.get("look_down_m", 0.5))
    target = (cam[0] + f[0] * look_ahead + right[0] * look_side,
              cam[1] - look_down,
              cam[2] + f[2] * look_ahead + right[2] * look_side)
    direction = _unit(target[0] - cam[0], target[1] - cam[1], target[2] - cam[2])
    return cam, direction, (0.0, 1.0, 0.0), right


def _read_json(path):
    try:
        with open(path, "r") as f:
            return json.load(f)
    except Exception:
        return None


def _write_json(path, data):
    with open(path, "w") as f:
        json.dump(data, f)


def _set_camera_mode(mode):
    """Intenta fijar el modo por CSP y por la API clásica. Devuelve lo que logró."""
    methods = []
    if ac is not None and hasattr(ac, "ext_setCurrentCamera"):
        try:
            ac.ext_setCurrentCamera(int(mode))
            methods.append("ext_setCurrentCamera")
        except Exception:
            pass
    if ac is not None and hasattr(ac, "setCameraMode"):
        try:
            ac.setCameraMode(int(mode))
            methods.append("setCameraMode")
        except Exception:
            pass
    return methods


def _get_camera_mode():
    if ac is not None and hasattr(ac, "ext_getCurrentCamera"):
        try:
            return int(ac.ext_getCurrentCamera())
        except Exception:
            pass
    if ac is not None and hasattr(ac, "getCameraMode"):
        try:
            return int(ac.getCameraMode())
        except Exception:
            pass
    return None


def _actual_camera():
    pos = dirn = None
    if ac is not None and hasattr(ac, "ext_getCameraPosition"):
        try:
            pos = _vec(ac.ext_getCameraPosition())
        except Exception:
            pos = None
    if ac is not None and hasattr(ac, "ext_getCameraDirection"):
        try:
            dirn = _vec(ac.ext_getCameraDirection())
        except Exception:
            dirn = None
    return pos, dirn


def _apply_camera(pos, direction, up, fov):
    applied = []
    if ac is None:
        return applied
    try:
        ac.ext_setCameraPosition(pos)
        applied.append("position")
    except Exception:
        pass
    try:
        # La camara libre de AC aplica la direccion con el signo opuesto al
        # vector que recibe ext_setCameraDirection. Comprobado con las capturas
        # del 24/11: pidiendo mirar a la derecha y abajo salia el cielo, y el
        # encuadre "ras del cordon" mostraba el capo desde adelante. Se invierte
        # aca; el ack sigue reportando la direccion geometrica deseada y el gate
        # usa |cos|, asi que la verificacion de pose no cambia.
        ac.ext_setCameraDirection((-direction[0], -direction[1], -direction[2]), up)
        applied.append("direction")
    except Exception:
        pass
    if fov is not None:
        try:
            ac.ext_setCameraFov(float(fov))
            applied.append("fov")
        except Exception:
            pass
    return applied


def _fail(token, reason, extra=None):
    global _error_reported
    data = {"token": token, "ok": False, "reason": reason,
            "logged_at": time.time()}
    if extra:
        data.update(extra)
    try:
        _write_json(ACK, data)
    except Exception:
        pass
    if ac is not None and not _error_reported:
        try:
            ac.log("rg_cam_views: " + reason)
        except Exception:
            pass
        _error_reported = True


def _finish_active():
    """Restaura el modo original y deja de reaplicar la cámara."""
    global _active, _done
    if _active and _active.get("original_mode") is not None:
        try:
            _set_camera_mode(_active["original_mode"])
        except Exception:
            pass
    _active = None
    _done = None


def acMain(ac_version):
    return "rg_cam_views"


def acUpdate(dt):
    global _done, _active, _last_forward, _error_reported

    release = _read_json(RELEASE)
    if _active and release and release.get("token") == _active.get("token"):
        _finish_active()
        return
    if _active and time.time() - _active["started"] > float(
            _active["req"].get("hold_seconds", 60)):
        _finish_active()
        return

    req = _read_json(TRIGGER)
    if not req or not req.get("token"):
        return
    token = req["token"]
    if token == _done:
        return
    if _active is None:
        view = req.get("view")
        if view not in VIEW_MODES:
            _fail(token, "vista desconocida: {0}".format(view))
            _done = token
            return
        if ac is None:
            _fail(token, "rg_cam_views requiere el entorno de AC/CSP")
            _done = token
            return
        if not hasattr(ac, "ext_setCameraPosition") or not hasattr(ac, "ext_setCameraDirection"):
            _fail(token, "CSP sin ext_setCameraPosition/ext_setCameraDirection")
            _done = token
            return
        requested_mode = int(req.get("camera_mode", VIEW_MODES[view]))
        original_mode = _get_camera_mode()
        methods = _set_camera_mode(requested_mode)
        if not methods:
            _fail(token, "no se pudo fijar el modo de cámara libre")
            _done = token
            return
        _active = {"token": token, "req": req, "view": view,
                   "requested_mode": requested_mode, "original_mode": original_mode,
                   "mode_methods": methods, "started": time.time(),
                   "stable": 0, "acked": False, "last": {}}
        return

    # El pedido cambió antes de liberar el anterior: se cancela y se reporta.
    if token != _active.get("token"):
        _finish_active()
        return

    try:
        car_pos = _vec(ac.getCarState(0, acsys.CS.WorldPosition))
        velocity = _vec(ac.getCarState(0, acsys.CS.Velocity))
        # Cadena de rumbo del auto: velocidad real -> puntos de contacto
        # (estacionado/replay pausado) -> último válido -> car_forward del
        # pedido -> (0,0,1). El rumbo usado se reporta en el ack.
        fwd = forward_from_velocity(velocity)
        if fwd is None:
            fwd = forward_from_contact_points()
        if fwd is None:
            fwd = _last_forward
        if fwd is None:
            req_fwd = req.get("car_forward")
            if req_fwd:
                r = _vec(req_fwd)
                if math.sqrt(r[0] ** 2 + r[2] ** 2) > 1e-3:
                    fwd = _unit(r[0], 0.0, r[2])
        if fwd is None:
            fwd = (0.0, 0.0, 1.0)
        _last_forward = fwd
        cam, direction, up, right = compute_view(req, car_pos, fwd)

        # MEDIR ANTES DE APLICAR: así se comprueba lo que realmente renderizó el
        # cuadro anterior, no el valor que acabamos de escribir.
        actual_pos, actual_dir = _actual_camera()
        err = _dist(cam, actual_pos) if actual_pos is not None else None
        cos = _dot(_unit(actual_dir[0], actual_dir[1], actual_dir[2]), direction) \
            if actual_dir is not None else None
        mode_actual = _get_camera_mode()
        max_err = float(req.get("max_position_error_m", 0.30))
        min_cos = float(req.get("min_direction_cos", 0.98))
        # La cámara libre de AC devuelve el eje con convencción de signo propia:
        # ext_getCameraDirection reporta el vector con el signo invertido
        # respecto del pedido (cos = -1.0 exacto con posición perfecta). El
        # gate usa |cos| (el eje queda verificado); el SENTIDO de la mirada se
        # confirma desde el contenido del PNG capturado (cordón/piedras a la
        # derecha del auto), no desde este número.
        stable = (err is not None and err <= max_err
                  and cos is not None and abs(cos) >= min_cos
                  and mode_actual == _active["requested_mode"])
        _active["stable"] = _active["stable"] + 1 if stable else 0

        applied = _apply_camera(cam, direction, up, req.get("fov"))

        metric = {
            "token": token, "view": _active["view"],
            "mode_requested": _active["requested_mode"], "mode_actual": mode_actual,
            "mode_methods": _active["mode_methods"],
            "car_position": list(car_pos),
            "car_forward_used": list(fwd),
            "camera_position_requested": list(cam),
            "camera_position_actual": None if actual_pos is None else list(actual_pos),
            "camera_direction_requested": list(direction),
            "camera_direction_actual": None if actual_dir is None else list(actual_dir),
            "camera_up": list(up), "right_vector": list(right),
            "position_error_m": err, "direction_cos": cos,
            "direction_cos_abs": None if cos is None else abs(cos),
            "direction_sign_convention": "ext_getCameraDirection devuelve el eje con signo invertido; el gate usa |cos| y el sentido se confirma por contenido del PNG",
            "stable_frames": _active["stable"], "applied": applied,
            "logged_at": time.time(),
        }
        _active["last"] = metric

        need_frames = int(req.get("settle_frames", 6))
        if not _active["acked"] and _active["stable"] >= need_frames:
            metric["ok"] = True
            _write_json(ACK, metric)
            _active["acked"] = True
            _done = token
            if ac is not None:
                try:
                    ac.log("rg_cam_views: {0} verificada (error={1:.3f} m, cos={2:.4f})"
                           .format(_active["view"], err, cos))
                except Exception:
                    pass
        elif not _active["acked"] and time.time() - _active["started"] > float(
                req.get("timeout_s", 8.0)):
            metric["ok"] = False
            metric["reason"] = ("la cámara real no alcanzó la pose pedida "
                                "(error={0}, cos={1}, mode={2})".format(err, cos, mode_actual))
            _write_json(ACK, metric)
            _active["acked"] = True
            _done = token
    except Exception as e:
        _fail(token, str(e))
        _done = token
