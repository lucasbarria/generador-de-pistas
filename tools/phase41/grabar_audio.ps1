<#
PHASE41-B: graba lo que suena por la salida de audio predeterminada de Windows (WASAPI en modo loopback, API pública de Microsoft). No instala nada, no
pide administrador y no usa el micrófono. Compatible con Windows PowerShell 5.1 (el que trae Windows).

  powershell -NoProfile -ExecutionPolicy Bypass -File tools\phase41\grabar_audio.ps1 -Salida C:\p41\corrida1\audio.wav -Segundos 600 [-Parar C:\p41\corrida1\PARAR]

Termina al cumplirse -Segundos o cuando aparece el archivo -Parar. Deja audio.wav (formato de la mezcla de Windows, 32 bit float) y audio.json con la hora
exacta (época Unix) de la primera muestra. OJO: graba TODO lo que suena en la PC: cerrar música, chat y navegador.
Cuando nada suena, WASAPI loopback no entrega datos: esos huecos se escriben como silencio, por el reloj del dispositivo, para no correr los tiempos.
#>
param([Parameter(Mandatory = $true)][string]$Salida, [int]$Segundos = 600, [string]$Parar = '', [switch]$SoloCompilar)
$ErrorActionPreference = 'Stop'
$fuente = @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace P41 {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flujo, int estados, out IntPtr lista);
    [PreserveSig] int GetDefaultAudioEndpoint(int flujo, int rol, out IMMDevice disp);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int contexto, IntPtr parametros, [MarshalAs(UnmanagedType.IUnknown)] out object objeto);
  }
  [Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IAudioClient {
    [PreserveSig] int Initialize(int modo, int banderas, long bufer, long periodo, IntPtr formato, IntPtr sesion);
    [PreserveSig] int GetBufferSize(out uint cuadros);
    [PreserveSig] int GetStreamLatency(out long latencia);
    [PreserveSig] int GetCurrentPadding(out uint cuadros);
    [PreserveSig] int IsFormatSupported(int modo, IntPtr formato, out IntPtr parecido);
    [PreserveSig] int GetMixFormat(out IntPtr formato);
    [PreserveSig] int GetDevicePeriod(out long normal, out long minimo);
    [PreserveSig] int Start();
    [PreserveSig] int Stop();
    [PreserveSig] int Reset();
    [PreserveSig] int SetEventHandle(IntPtr evento);
    [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object servicio);
  }
  [Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IAudioCaptureClient {
    [PreserveSig] int GetBuffer(out IntPtr datos, out uint cuadros, out uint banderas, out ulong posicion, out ulong qpc);
    [PreserveSig] int ReleaseBuffer(uint cuadros);
    [PreserveSig] int GetNextPacketSize(out uint cuadros);
  }

  public static class Grabador {
    [DllImport("kernel32.dll")] static extern bool QueryPerformanceCounter(out long v);
    [DllImport("kernel32.dll")] static extern bool QueryPerformanceFrequency(out long v);
    static void Ver(int hr, string que) { if (hr < 0) throw new Exception(que + ": HRESULT 0x" + hr.ToString("X8")); }
    static double Epoca() { return (DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds; }

    // encabezado WAV con el formato exacto que da Windows (WAVEFORMATEX / EXTENSIBLE); los tamaños se corrigen al final
    static void Encabezado(BinaryWriter w, byte[] fmt, long datos) {
      uint n = (uint)Math.Min(datos, 0xFFFFFFFFL - 100);
      w.Seek(0, SeekOrigin.Begin);
      w.Write(new char[] { 'R', 'I', 'F', 'F' }); w.Write((uint)(20 + fmt.Length + n)); w.Write(new char[] { 'W', 'A', 'V', 'E', 'f', 'm', 't', ' ' });
      w.Write((uint)fmt.Length); w.Write(fmt); w.Write(new char[] { 'd', 'a', 't', 'a' }); w.Write(n);
    }

    public static string Grabar(string salida, int segundos, string parar) {
      IMMDevice disp; object o; IntPtr pf; long f, q0; uint n, b; IntPtr p; ulong pos, qpc;
      IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      Ver(en.GetDefaultAudioEndpoint(0, 1, out disp), "salida de audio predeterminada");            // eRender, eMultimedia
      Guid ic = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), icc = new Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317");
      Ver(disp.Activate(ref ic, 23, IntPtr.Zero, out o), "IAudioClient"); IAudioClient cli = (IAudioClient)o;
      Ver(cli.GetMixFormat(out pf), "GetMixFormat");
      int extra = Marshal.ReadInt16(pf, 16); byte[] fmt = new byte[18 + extra]; Marshal.Copy(pf, fmt, 0, fmt.Length);
      int canales = BitConverter.ToInt16(fmt, 2), sr = BitConverter.ToInt32(fmt, 4), bloque = BitConverter.ToInt16(fmt, 12), bits = BitConverter.ToInt16(fmt, 14);
      Ver(cli.Initialize(0, 0x00020000, 5000000, 0, pf, IntPtr.Zero), "Initialize (loopback)");       // compartido, AUDCLNT_STREAMFLAGS_LOOPBACK, 0,5 s
      Ver(cli.GetService(ref icc, out o), "IAudioCaptureClient"); IAudioCaptureClient cap = (IAudioCaptureClient)o;
      QueryPerformanceFrequency(out f);
      long escritos = 0, huecos = 0, silencio = 0; double inicio = 0;
      using (FileStream fs = new FileStream(salida, FileMode.CreateNew, FileAccess.Write, FileShare.Read)) {
        BinaryWriter w = new BinaryWriter(fs); Encabezado(w, fmt, 0);
        Ver(cli.Start(), "Start"); QueryPerformanceCounter(out q0); inicio = Epoca(); double c0 = q0 * 1e7 / f; byte[] cero = new byte[bloque * sr / 10], buf = new byte[bloque * sr];
        while (true) {
          long q; QueryPerformanceCounter(out q); double seg = (q - q0) / (double)f;
          if (seg >= segundos || (parar.Length > 0 && File.Exists(parar))) break;
          Ver(cap.GetNextPacketSize(out n), "GetNextPacketSize");
          if (n == 0) { Thread.Sleep(5); continue; }
          Ver(cap.GetBuffer(out p, out n, out b, out pos, out qpc), "GetBuffer");
          // hueco: el paquete se capturó (qpc, en 100 ns) después de lo que llevamos escrito → rellenar con silencio
          long debe = (long)((qpc - c0) / 1e7 * sr) - escritos;
          if (qpc > 0 && debe > sr / 50) { huecos++; silencio += debe; while (debe > 0) { int m = (int)Math.Min(debe, sr / 10); w.Write(cero, 0, m * bloque); debe -= m; escritos += m; } }
          int largo = (int)n * bloque; if (buf.Length < largo) buf = new byte[largo];
          if ((b & 2) != 0) Array.Clear(buf, 0, largo); else Marshal.Copy(p, buf, 0, largo);             // AUDCLNT_BUFFERFLAGS_SILENT
          w.Write(buf, 0, largo); escritos += n;
          Ver(cap.ReleaseBuffer(n), "ReleaseBuffer");
        }
        cli.Stop(); Encabezado(w, fmt, escritos * bloque); w.Flush();
      }
      Marshal.FreeCoTaskMem(pf);
      return "{\"inicio_epoca\": " + inicio.ToString("F4", System.Globalization.CultureInfo.InvariantCulture) + ", \"sr\": " + sr + ", \"canales\": " + canales + ", \"bits\": " + bits + ", \"cuadros\": " + escritos + ", \"huecos_en_silencio\": " + huecos + ", \"cuadros_de_silencio\": " + silencio + "}";
    }
  }
}
'@
Add-Type -TypeDefinition $fuente -Language CSharp
if ($SoloCompilar) { 'compila'; exit 0 }
$carpeta = Split-Path -Parent $Salida
if ($carpeta -and -not (Test-Path $carpeta)) { New-Item -ItemType Directory -Path $carpeta | Out-Null }
if (Test-Path $Salida) { throw "$Salida ya existe: no se pisa" }
"grabando la salida de audio de Windows en $Salida (máx. $Segundos s)"
$r = [P41.Grabador]::Grabar((Join-Path (Resolve-Path $(if ($carpeta) { $carpeta } else { '.' })) (Split-Path -Leaf $Salida)), $Segundos, $Parar)
[IO.File]::WriteAllText([IO.Path]::ChangeExtension((Resolve-Path $Salida).Path, '.json'), $r)
$r
