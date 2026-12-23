-- PHASE41-B: qué superficie y qué agarre aplica AC bajo cada rueda (auto 0 y 1). SOLO LECTURA. Un CSV por sesión en logs\ de la app.
-- Un campo que esta versión de CSP no tenga queda vacío (no se inventa) y se anota en la primera línea del log de CSP.
local dir = ac.getFolder(ac.FolderID.ScriptOrigin) .. '/logs'
io.createDir(dir)
local ruta = dir .. '/p41_sonda_' .. os.date('%Y%m%d_%H%M%S') .. '.csv'
local f = io.open(ruta, 'w')
local CAMPOS = { 'surfaceGrip', 'surfaceSectionIndex', 'surfaceExtendedType', 'surfaceType', 'surfaceDirt', 'surfaceValidTrack', 'waterThickness', 'load', 'loadK', 'suspensionTravel', 'ndSlip' }
local W = { 'FL', 'FR', 'RL', 'RR' }
local cab = { 'epoca', 't', 'auto', 'kmh', 'spline' }
for _, w in ipairs(W) do for _, c in ipairs({ 'cx', 'cy', 'cz' }) do cab[#cab + 1] = c .. '_' .. w end for _, c in ipairs(CAMPOS) do cab[#cab + 1] = c .. '_' .. w end end
if f then f:write(table.concat(cab, ',') .. '\n') end
local function leer(o, k) local ok, v = pcall(function() return o[k] end) if ok then return v end return nil end
local function txt(v) if type(v) == 'number' then return string.format('%.5f', v) elseif type(v) == 'boolean' then return v and '1' or '0' elseif v == nil then return '' end return (tostring(v):gsub('[,\n]', ' ')) end
local t, ac0, filas, faltan = 0, 0, 0, nil
function script.update(dt)
  t = t + dt ac0 = ac0 + dt
  if not f or ac0 < 0.02 then return end
  ac0 = 0
  for i = 0, 1 do
    local c = ac.getCar(i)
    if c then
      local r = { tostring(os.time()), txt(t), tostring(i), txt(leer(c, 'speedKmh')), txt(leer(c, 'splinePosition')) }
      for w = 0, 3 do
        local q = c.wheels[w]
        local p = leer(q, 'contactPoint')
        r[#r + 1], r[#r + 2], r[#r + 3] = p and txt(p.x) or '', p and txt(p.y) or '', p and txt(p.z) or ''
        for _, k in ipairs(CAMPOS) do r[#r + 1] = txt(leer(q, k)) end
      end
      if not faltan then
        faltan = {} for _, k in ipairs(CAMPOS) do if leer(c.wheels[0], k) == nil then faltan[#faltan + 1] = k end end
        ac.log('[p41_sonda] campos que faltan: ' .. (#faltan > 0 and table.concat(faltan, ' ') or 'ninguno'))
      end
      f:write(table.concat(r, ',') .. '\n') filas = filas + 1
    end
  end
  if filas % 200 < 2 then f:flush() end
end
function windowMain() ui.text('Grabando ' .. filas .. ' filas') ui.text(ruta) end
