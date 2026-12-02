# rg_cam_closeup — app efímera de CSP para la captura de primer plano del pipeline.
# Solo escribe dos archivos de control en el perfil aislado y coloca la cámara
# libre a una altura conocida sobre el vehículo, con el replay en pausa.
# No modifica race.ini, controles, presets ni archivos de la pista.
import ac
import acsys
import json
import math
import os
import time

OUT = os.path.join(os.path.expanduser("~"), "Documents", "Assetto Corsa", "out")
TRIGGER = os.path.join(OUT, "rg_cam_closeup_trigger.json")
ACK = os.path.join(OUT, "rg_cam_closeup_ack.json")
_done = None
_error_reported = False


def _vec(v):
    return (float(v[0]), float(v[1]), float(v[2]))


def _unit(x, y, z):
    n = math.sqrt(x * x + y * y + z * z)
    if n < 1e-6:
        return (0.0, -1.0, 0.0)
    return (x / n, y / n, z / n)


def acMain(ac_version):
    return "rg_cam_closeup"


def acUpdate(dt):
    global _done, _error_reported
    if not os.path.isfile(TRIGGER):
        return
    try:
        with open(TRIGGER, "r") as f:
            req = json.load(f)
    except Exception:
        return
    token = req.get("token")
    if not token or token == _done:
        return
    if not hasattr(ac, "ext_setCameraPosition") or not hasattr(ac, "ext_setCameraDirection"):
        _fail(token, "CSP sin ext_setCameraPosition/ext_setCameraDirection")
        return
    try:
        p = _vec(ac.getCarState(0, acsys.CS.WorldPosition))
        v = _vec(ac.getCarState(0, acsys.CS.Velocity))
        h = math.sqrt(v[0] * v[0] + v[2] * v[2])
        fx, fz = (v[0] / h, v[2] / h) if h > 0.1 else (0.0, 1.0)
        height = float(req.get("height_m", 1.5))
        ahead = float(req.get("ahead_m", 2.5))
        look_m = float(req.get("look_m", 1.5))
        cam = (p[0] + fx * ahead, p[1] + height, p[2] + fz * ahead)
        # closeup: centro del cuadro en el ripio 1,5 m por delante de la cámara.
        # poses V6: mismo encuadre que la referencia RBR / mirada lejos, sin roll.
        look = (cam[0] + fx * look_m, p[1], cam[2] + fz * look_m)
        fwd = _unit(look[0] - cam[0], look[1] - cam[1], look[2] - cam[2])
        up = (0.0, 1.0, 0.0) if look_m > 5.0 else _unit(fx, 0.0, fz)
        ac.ext_setCameraPosition(cam)
        ac.ext_setCameraDirection(fwd, up)
        actual = _vec(ac.ext_getCameraPosition()) if hasattr(ac, "ext_getCameraPosition") else cam
        result = {
            "token": token,
            "ok": True,
            "height_m": height,
            "ahead_m": ahead,
            "car_position": list(p),
            "camera_position_requested": list(cam),
            "camera_position_actual": list(actual),
            "camera_direction": list(fwd),
            "camera_up": list(up),
            "logged_at": time.time(),
        }
        with open(ACK, "w") as f:
            json.dump(result, f)
        _done = token
        ac.log("rg_cam_closeup: camara fija a %.2f m" % height)
    except Exception as e:
        _fail(token, str(e))


def _fail(token, reason):
    global _error_reported
    try:
        with open(ACK, "w") as f:
            json.dump({"token": token, "ok": False, "reason": reason}, f)
    except Exception:
        pass
    if not _error_reported:
        ac.log("rg_cam_closeup: " + reason)
        _error_reported = True
