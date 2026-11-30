import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const load = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const css = load('public/ud-mobile-responsive.css');
for (const name of ['index.html', 'practice.html', 'catalog.html', 'tutorial.html']) {
  assert.match(load(`public/${name}`), /href="\/ud-mobile-responsive\.css"/, `${name}: cargar CSS móvil`);
}
assert.match(css, /orientation:\s*portrait/, 'layout para móvil vertical');
assert.match(css, /orientation:\s*landscape/, 'layout para móvil horizontal');
assert.match(css, /body:has\(#home:not\(\.hidden\)\)/, 'menu principal responsive');
assert.match(css, /#battleView \.battle-stage/, 'escenario responsive');
assert.match(css, /#battleView \.battle-command-panel/, 'acciones de combate responsive');
assert.match(css, /\.ud-chooser-dialog/, 'selector de equipos responsive');
assert.match(css, /\.catalog-toolbar/, 'catalogo responsive');
assert.match(css, /#udPracticeHomeNav/, 'cabecera de entrenamiento responsive');
assert.ok(!css.includes('image-rendering: smooth'), 'pixel art intacto');
console.log('Alpha 1.0: reglas móviles presentes en Main, Catálogo, Entrenamiento y Combate.');
