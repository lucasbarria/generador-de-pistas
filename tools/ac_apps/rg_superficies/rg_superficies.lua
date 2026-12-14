-- RG Superficies (10/12/2026): telemetría por rueda para separar «valor del archivo» de «lo que AC aplica».
-- SOLO LECTURA: no toca la física del auto ni de la pista. Graba un CSV por sesión en la carpeta de la app (logs\).
-- Campos que la API de CSP no exponga en esta versión quedan vacíos (no se inventan).
local car = ac.getCar(0)
local dir = ac.getFolder(ac.FolderID.ScriptOrigin) .. '/logs'
io.createDir(dir)
local path = dir .. '/rg_superficies_' .. os.date('%Y%m%d_%H%M%S') .. '.csv'
local f = io.open(path, 'w')
local W = { 'FL', 'FR', 'RL', 'RR' }
local cols = { 't', 'dist_km', 'pos', 'kmh', 'gas', 'freno', 'volante' }
for _, w in ipairs(W) do for _, c in ipairs({ 'tipo', 'sector', 'agarre', 'suciedad', 'slip_long', 'slip_ang', 'nd_slip', 'vel_ang' }) do cols[#cols + 1] = w .. '_' .. c end end
if f then f:write(table.concat(cols, ',') .. '\n') end
local function get(o, k) local ok, v = pcall(function() return o[k] end); if ok and v ~= nil then return v end return '' end
local function num(v) if type(v) == 'number' then return string.format('%.4f', v) end if type(v) == 'boolean' then return v and 1 or 0 end return tostring(v or '') end
local t, acc, last = 0, 0, {}
function script.update(dt)
  if not f or not car then return end
  t = t + dt; acc = acc + dt; if acc < 0.05 then return end; acc = 0 -- 20 muestras por segundo
  local row = { num(t), num(get(car, 'distanceDrivenSessionKm')), num(get(car, 'splinePosition')), num(get(car, 'speedKmh')), num(get(car, 'gas')), num(get(car, 'brake')), num(get(car, 'steer')) }
  for i = 0, 3 do local w = car.wheels[i]
    for _, k in ipairs({ 'surfaceType', 'surfaceSectorID', 'surfaceGrip', 'tyreDirty', 'slipRatio', 'slipAngle', 'ndSlip', 'angularSpeed' }) do row[#row + 1] = num(get(w, k)) end
    last[i] = { get(w, 'surfaceGrip'), get(w, 'surfaceSectorID') } end
  f:write(table.concat(row, ',') .. '\n'); if math.floor(t) % 5 == 0 then f:flush() end
end
function windowMain()
  ui.text('Grabando: ' .. path)
  for i = 0, 3 do local l = last[i] or {} ui.text(string.format('%s  agarre %s  sector %s', W[i + 1], num(l[1]), num(l[2]))) end
  ui.text(string.format('%.0f km/h', car and car.speedKmh or 0))
end
