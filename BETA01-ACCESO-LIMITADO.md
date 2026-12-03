> Este documento describe el parche independiente de cierre, no el ZIP de desarrollo Beta. Consultar BETA01-ESTADO.md.

# Universal Duels — cierre temporal de cuentas

Base: Main Alpha 1.0 `Universal-Duels-MAIN-ALPHA10-ESTADOS-ANIMADOS-SIN-OVALO.zip`. No cambios al Editor ni al motor de combate.

Al desplegar este paquete, `UD_LIMITED_ACCESS = "true"` (wrangler.toml) activa el modo temporal. El Worker deniega las rutas de cuentas, no autentica cookies existentes y no escribe estadísticas de partidas asociadas a cuentas mientras el cierre esté activo. No elimina cuentas, sesiones ni equipos existentes. El menú permite entrar como invitado sin tutorial, con acceso a práctica y salas privadas; el catálogo y los equipos locales siguen disponibles. Las salas existentes ligadas a una cuenta pueden requerir una nueva sala como invitado durante el cierre.

Reapertura manual: cambiar `UD_LIMITED_ACCESS` a `"false"` en `wrangler.toml` y desplegar cuando la versión Beta esté validada; no hay reloj automático. Esta reapertura aislada restablece el flujo Alpha anterior, no activa progresión Beta.

Verificación: 96 pruebas previas y una nueva de bloqueo de cuentas, sin modificaciones a sus datos, restablecimiento y UI de invitado. No se ejecutó un despliegue real ni una prueba gráfica en producción. No incorpora todavía las funciones completas de Beta 0.1.
