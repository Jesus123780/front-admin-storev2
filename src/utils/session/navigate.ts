/** Full-page navigation (drops every cached query of the previous store). */
export const navigateTo = (path: string): void => {
  window.location.assign(path)
}
