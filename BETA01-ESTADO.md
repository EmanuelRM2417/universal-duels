# Universal Duels — Beta 0.1: estado de desarrollo

## Entrega y seguridad de despliegue

**No es una Beta completa.** Para activar el cierre temporal público, usar únicamente `Universal-Duels-MAIN-ALPHA10-ACCESO-LIMITADO.zip`. Este es un parche separado, con 97/97 pruebas aprobadas, que no modifica el motor ni el Editor. La bandera `UD_LIMITED_ACCESS = "true"` bloquea cuentas en el servidor; se conserva la información existente. El retorno a Alpha mediante `false` no equivale al lanzamiento de Beta.

Las bases del trabajo son `Universal-Duels-MAIN-ALPHA10-ESTADOS-ANIMADOS-SIN-OVALO.zip` y `Universal-Duels-EDITOR-ALPHA10-OPTIMIZADO.zip`. No se han eliminado archivos existentes, cambiado los datos del catálogo ni desplegado el juego. Los ZIP de desarrollo conservan el cierre activado y deben mantenerse fuera de producción hasta completar la integración.

## Implementación presente en el Main de desarrollo

- Acceso limitado heredado del parche independiente.
- IA de práctica con selección de consumibles: Fácil espacia sus usos, evita gastarlos de inmediato y utiliza una decisión probabilística; Difícil valora los efectos de los consumibles y el estado de los combatientes. Respeta restricciones del motor y la disponibilidad de los consumibles. Los efectos complejos no están todos cubiertos por la heurística.
- Constructor con categorías independientes: rápida (5 personajes, 2 consumibles, 3 equipos) y competitiva (8 personajes, 3 consumibles, 5 equipos). Validación de capacidad en servidor, conservación de equipos anteriores y distinción visual de posiciones iniciales. Los equipos rápidos todavía no se pueden utilizar en partidas reales; práctica y privada conservan sus reglas normales.
- Módulo de progresión con las cinco etapas narrativas, IDs, oleadas, multiplicadores, bendiciones y recompensas definidos como datos. Selección inicial de dios y elemental; animal; tercer elemental; cuarto elemental y Don Quijote; dos elementales finales de 17 opciones. Estado inicial vacío y resultado de 8 personajes, más Manzana y Escudo.
- Lógica de masa cósmica, precios de invocación, primera invocación de consumible gratuita con `pistola-laser`, misiones y recompensas, validación de propiedad y último equipo por formato. El estado persistente usa transacciones y recibos idempotentes del almacenamiento Durable Object existente. No hay una API pública que permita al cliente acreditar victorias arbitrarias.
- Lectura de recursos publicados de Beta desde Editor; uso de iconos publicados en los accesos de práctica y privada.

## Editor de recursos

Nuevo panel Recursos Beta para cargar iconos de casual, práctica, privada, rápida, normal, singles y doubles; y GIF del portal de invocación. Borrador y publicación manual, con acceso protegido. Los archivos son aportados por el propietario. La interfaz de tienda y la animación de invocación del personaje aún no están integradas.

## Pendiente de integración

- Cola pública de emparejamiento por formato/modalidad, cancelación y sustitución por bot Fácil a los 10 segundos; flujo completo de partida casual y combates rápidos reales de 5+2.
- Ejecución de la introducción obligatoria dentro del motor: diálogos, guía contextual, cambios forzados, oleadas asimétricas, tres combatientes activos en las fases especiales, jefe con barra y tamaño ampliados, bendiciones, protección contra derrota y animación de trirayo. La lógica de recompensas existe, pero no está conectada a victorias verificadas en esos combates.
- Pantallas de tienda, invocación animada, misiones, inventario y guía; aplicación efectiva de la propiedad de personajes/consumibles, concesión de masa cósmica y persistencia del último equipo tras las partidas reales. Migración de cuentas antiguas a la progresión nueva.
- Pruebas de integración reales en Cloudflare y verificación visual en escritorio/móvil.
- Rankeds y Challengers: fuera del alcance solicitado.

## Interpretaciones provisionales

- Segundo combate: cuatro elementales, pues se mencionan cinco pero se enumeran solo Roca, Planta, Viento y Hielo. Con cuatro se completa el conjunto de 20 elementales.
- Jefe Divinidad: PS equivalentes al 1000 % de los PS originales (×10), daño ×1,5.
- Misiones de calendario: GMT−6, semanal desde lunes, mensual desde el día 1. Recompensas acreditadas una sola vez automáticamente; invocaciones aleatorias de contenido aún no desbloqueado, sin cargo si se agota el catálogo.
- Provisionalmente no se da masa cósmica de partida ni avance de misiones repetibles por los cinco combates obligatorios de introducción; los desbloqueos de personajes sí se contabilizan para la misión mensual. Estas decisiones se pueden ajustar antes de conectar la progresión a las batallas.

## Validación local

- Main limitado independiente: 97/97.
- Main de desarrollo: 102/102 archivos de pruebas de regresión; 135 comprobaciones de sintaxis JavaScript, incluyendo scripts HTML.
- Editor: 106/106 archivos de pruebas de regresión; 143 comprobaciones de sintaxis JavaScript, incluyendo scripts HTML. Las pruebas de referencias cruzadas se ejecutaron con Main y Editor en directorios contiguos.
- Estas pruebas no sustituyen la validación de la Beta completa en producción. No se ha probado el flujo de usuario completo en un navegador ni en Cloudflare.
