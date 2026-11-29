# Universal Duels Alpha 1.0 — Main

- Fondos del menú: gestionados desde la galería privada «Fondos del menú» del Editor, con PNG panorámicos 16:9. No editar `ud-main-menu.js` ni colocar archivos en `public/assets/menu-scenes` para añadir fondos.
- El Main consulta `/api/menu-scenes` y muestra únicamente imágenes activas. Si no hay ninguna, conserva el fondo CSS pixel art de reserva.
- El Editor utiliza los mismos bindings `PUBLIC_CONTENT` (KV) y `EDITOR_SPRITES` (R2) ya existentes; no son necesarios nuevos bindings.
- Para habilitar la galería se debe desplegar **una vez** esta versión de Main y Editor. Después, los fondos se añaden, desactivan o reemplazan desde el Editor sin nuevo despliegue de código; pulsar «Aplicar al menú» para publicar la selección.
- El flujo de publicación manual del catálogo y los combates existentes no se modifica.
