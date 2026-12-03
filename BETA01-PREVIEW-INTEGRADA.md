# Beta 0.1 — Preview integrada al Main público

Base: `Universal-Duels-MAIN-BETA01-DESARROLLO-PARCIAL.zip` con los archivos de interfaz y la IA pública de `Universal-Duels-MAIN-ALPHA10-ACCESO-LIMITADO.zip`.

- Desplegar este ZIP como Main en el Worker actual. No requiere otro Worker, dominio, variable, KV ni cambio en Editor. El cierre de cuentas sigue activo (`UD_LIMITED_ACCESS = "true"`).
- Abrir el dominio normal en una ventana de incógnito, pulsar siete veces seguidas el botón de perfil/logo de la esquina superior izquierda e introducir el código acordado. El código no está en los archivos públicos ni se guarda en texto plano en el repositorio. No publicar el repositorio fuente; el hash de un PIN corto no ofrece seguridad fuerte ante acceso al código.
- El servidor crea una sesión aleatoria en Durable Objects, con cookie de sesión HttpOnly/Secure/SameSite=Strict, caducidad de ocho horas y cinco intentos por IP cada quince minutos. No se habilita Google ni se crea una cuenta real. Para salir, repetir las siete pulsaciones y confirmar, o cerrar todas las ventanas de incógnito.
- La interfaz Alpha limitada se sirve por defecto; los archivos modificados de Beta y su API de recursos se entregan solo tras verificar la sesión. Se deshabilita la caché de las variantes. Se conservan la IA anterior y el comportamiento normal de las salas públicas. Las salas de preview están separadas por prefijo; las prácticas, por sesión. Las partidas de preview no alimentan el monitor de partidas ni las cuentas reales.
- Se conserva el catálogo publicado y la configuración de despliegue existente, salvo el enrutamiento de assets a través del Worker, imprescindible para controlar qué variante se entrega. El código de combate compartido permanece intacto. El cierre sigue siendo una transición manual: no basta con cambiar la bandera para lanzar Beta; debe publicarse la versión final sin esta barrera temporal.

## Límites

La base Beta sigue siendo parcial. La introducción de cinco combates, el emparejamiento y la interfaz completa de progresión aún no están integrados. Este parche permite entrar como invitado al avance actual y prepara la barrera de acceso para pruebas posteriores; no convierte el tutorial antiguo en el nuevo ni simula victorias. No se ha desplegado ni probado con un navegador conectado a Cloudflare. La autorización de preview no otorga acceso a cuentas de jugadores. Los datos locales del navegador pertenecen al mismo origen; utilizar incógnito como se indicó para no mezclar equipos locales con el navegador habitual.

## Pruebas

103/103 archivos de pruebas aprobados localmente, incluida la autenticación con el PIN acordado, acceso sin cookie, cookie falsa, salida, límite de intentos, separación de partidas y bloqueo de cuentas. El test se puede ejecutar con `npm test`; la prueba de introducción del PIN real es opcional mediante una variable local de test (`UD_TEST_PREVIEW_PIN`), no requerida para desplegar.
