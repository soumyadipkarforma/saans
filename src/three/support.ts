// Kept apart from loop.ts so the main bundle can ask without loading three.js.
// A cheap feature check: creating a real WebGL context here costs seconds on software renderers,
// so a browser that has the API but cannot make a context is handled where the renderer is made.
export function canRender3d(): boolean {
  return typeof WebGL2RenderingContext !== 'undefined';
}
