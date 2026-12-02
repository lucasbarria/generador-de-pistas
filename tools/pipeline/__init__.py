"""Pipeline 100 % automático (Tarea C).

Este paquete contiene las herramientas del pipeline. Todos los artefactos que
genera se escriben debajo de ``runs/`` o ``docs/pipeline/``; nunca modifica
fuentes, configuración ni evidencias anteriores del repositorio.

La regla más importante está en :mod:`tools.pipeline.ac_lock`: si el archivo
``AC_EN_USO.lock`` existe, ninguna herramienta de aquí puede lanzar AC,
enviar teclas ni capturar pantalla.
"""
