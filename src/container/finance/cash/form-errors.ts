export interface FieldProblem<F extends string> { field: F, message: string }

/** Enfoca el campo que impide continuar. Se busca por `name` o por el id de su contenedor. */
export const focusField = (root: HTMLElement | null, field: string): void => {
  root?.querySelector<HTMLElement>(`[name="${field}"], [data-field="${field}"] input`)?.focus()
}
