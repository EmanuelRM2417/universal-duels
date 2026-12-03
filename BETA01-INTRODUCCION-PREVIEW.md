# Universal Duels — Beta 0.1 · Introducción de la preview privada

## Actualización
Actualizar únicamente Main sobre `Universal-Duels-MAIN-BETA01-CONDICIONES-ATAQUE-USADO.zip` y desplegar manualmente como de costumbre. No se requiere modificar Cloudflare, configurar otro Worker, ni actualizar el Editor. El público conserva Alpha 1.0 con cuentas deshabilitadas. Los archivos de `public/__alpha/`, Wrangler, package.json y workflows de despliegue son idénticos a la base.

## Cómo probar
1. Abrir la página en incógnito y pulsar siete veces seguidas el logo de Universal Duels. Introducir el código de preview previamente acordado.
2. La introducción se inicia automáticamente como invitado. No se requiere crear cuenta ni pulsar el antiguo botón Tutorial.
3. Completar los diálogos, las cinco batallas y las selecciones de recompensas. Cada victoria se resuelve en el motor del servidor. Se conserva el progreso al recargar mientras siga vigente la sesión privada.
4. `Reiniciar prueba` permite volver al principio. La operación solo borra el progreso narrativo de la sesión de preview. Salir de la preview o dejar que expire su autorización elimina estos datos de prueba.

## Implementación
- Ruta de historia privada autorizada por la cookie de preview y aislada en el Durable Object de esa sesión. No acepta victorias, equipos, estadísticas ni recompensas declaradas por el navegador. Las acciones incluyen ronda/fase y las elecciones se validan con las opciones disponibles. Estado de combate y progresión se guardan juntos.
- Cinco combates con los IDs previamente definidos, en Singles y Doubles, incluidos los relevos obligatorios a Poseidón y Hades, las oleadas, los modificadores de PS/daño, las bendiciones, los tres rivales simultáneos, la incorporación temporal de los otros dioses, el bloqueo de cambio en la fase del jefe y el remate visual. Los modificadores solo existen en el contexto narrativo; no alteran las fichas del catálogo.
- El combate narrativo impide una derrota total, desactiva la rendición y el temporizador. Las ayudas explican las mecánicas y el uso de consumibles, con aviso contextual al bajar los PS. El remate de jefe se dibuja en la interfaz a partir de los sprites publicados y una animación CSS.
- Diálogos y selecciones después de cada victoria. Se desbloquean ocho personajes, dos consumibles y el dios guía; las diecisiete opciones finales excluyen los tres elementales ya elegidos. La invitación a la primera invocación gratuita se explica al final; su interfaz no forma parte de este parche.
- Se valida la publicación de los personajes y consumibles necesarios para cada etapa; si falta alguno, se muestra su ID y el combate no comienza. No se crean personajes ficticios ni se reemplaza el catálogo real.

## Criterios y límites
- Combate 2: cuatro elementales enumerados (Roca, Planta, Viento y Hielo); la mención original a cinco no incluía otro ID. El jefe tiene 1000 % de sus PS base (×10). Las cinco victorias narrativas no conceden masa cósmica por combate; permanece la lógica anterior de recompensas y misiones.
- No se integran aquí el emparejamiento, la tienda, el uso posterior de la colección de prueba en partidas normales, ni Rankeds/Challengers. El objetivo de esta entrega es poder jugar y completar la introducción desde la preview.
- 105/105 pruebas de regresión locales aprobadas; la prueba nueva ejecuta los cinco combates y las recompensas con un catálogo simulado, y comprueba autorización, aislamientos, relevos, oleadas, PS del jefe, bendiciones, selección final, prevención de derrota y reinicio. 150 comprobaciones de sintaxis JavaScript, sin errores. Se repitió la prueba narrativa seis veces más sin fallos.
- La navegación de Chromium fue bloqueada por la infraestructura (`ERR_BLOCKED_BY_ADMINISTRATOR`). No se validó en navegador real la presentación, ni el balance y posibles interacciones con los movimientos y habilidades del catálogo publicado. No se realizó despliegue en Cloudflare.
