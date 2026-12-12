/**
 * Imagen por defecto de un producto sin imagen.
 *
 * En desarrollo el servidor corre desde la raíz del proyecto, así que
 * `process.cwd()/public` existe. En la app empaquetada Next corre dentro del
 * proceso de escritorio y `process.cwd()` es la carpeta desde donde se abrió la
 * app, no la del front: ahí el archivo no se encontraba y la ruta respondía
 * vacío (imagen rota). El escritorio publica la carpeta real en `POS_APP_DIR`.
 */
import path from 'node:path'

export const PLACEHOLDER_RELATIVE_PATH = path.join('public', 'images', 'placeholder-image.webp')

/**
 * Rutas donde puede estar el archivo, en orden de preferencia y sin repetir.
 * @param env - Entorno del proceso.
 * @param cwd - Carpeta de trabajo del proceso.
 * @returns Rutas absolutas candidatas.
 */
export const placeholderCandidates = (
  env: Readonly<Record<string, string | undefined>>,
  cwd: string
): string[] => {
  const roots = [env.POS_APP_DIR, cwd]
    .map(root => `${root ?? ''}`.trim())
    .filter(root => root !== '')
  return [...new Set(roots.map(root => path.resolve(root, PLACEHOLDER_RELATIVE_PATH)))]
}

/**
 * Último recurso si el archivo no está en ninguna ruta: un marcador vectorial
 * mínimo. Una respuesta vacía se ve como imagen rota con el texto alternativo.
 */
export const FALLBACK_PLACEHOLDER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 275" role="img" aria-label="Sin imagen">' +
  '<rect width="300" height="275" fill="#b7c4cc"/>' +
  '<circle cx="118" cy="92" r="16" fill="#f4f6f7"/>' +
  '<path d="M0 275V190q40-34 78-6t70-50q28-22 60 0t92 76v65z" fill="#f4f6f7"/>' +
  '</svg>'
