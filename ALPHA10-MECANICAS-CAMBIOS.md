# Universal Duels Alpha 1.0 — Mecánicas pendientes + interfaz móvil

Partiendo de los ZIP anteriores «MOVIL-CORREGIDO». Se han mantenido las correcciones para teléfonos.

- **Ruleta:** acción compuesta con subreglas; elige una alternativa uniformemente (1/N), sin activar las demás. El momento pertenece a la regla principal y es libremente configurable.
- **Grupo de efectos:** acción compuesta que ejecuta todos sus efectos; puede aparecer como resultado de una Ruleta. Los efectos internos tienen objetivo, duración y retraso propios.
- **Retrasar:** cada regla admite `delayTurns` entero de 0 a 9999. En ejecución, el efecto queda programado y se resuelve cuando corresponde; los pendientes del personaje se cancelan al cambiar voluntaria o forzosamente o ser derrotado.
- **Impedir moverse:** acción de configuración personal `prevent_moving` con duración positiva. Bloquea movimientos, cambio y consumibles. El personaje envía automáticamente una acción interna `idle`, sin permitir usarla manualmente. Las acciones programadas pueden ejecutarse y sustituyen el mensaje «no hizo nada».
- **No hacer nada:** se conserva el efecto restrictivo `do_nothing` de la versión anterior, separado de la configuración `prevent_moving`.
- **GIF:** velocidad por personaje `idleGifSpeed` entre ×0.1 y ×4 (por defecto ×0.5), editable desde el Editor; al publicar se genera el GIF a la velocidad elegida, con el PNG como respaldo. Los GIF originales de las dos perspectivas siguen siendo opcionales.
- **Sprites por contexto:** PNG estático en listados y tarjetas; GIF animado en la ficha individual del Catálogo, selección de cambios durante el combate y personajes activos.

Los formatos de reglas y GIF se comparten entre Main y Editor. **Actualizar y desplegar los dos repositorios** y publicar los borradores del catálogo desde el Editor para usar nuevas velocidades o reglas.

Pruebas locales: Node.js (Main y Editor) y validación de sintaxis de scripts. No equivale a una verificación en el servicio de Cloudflare ni en teléfonos reales.
