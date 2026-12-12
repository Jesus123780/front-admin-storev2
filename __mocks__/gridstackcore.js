// Stub de gridstackcore para Jest: el paquete no resuelve en el entorno de pruebas.
const React = require('react')

module.exports = {
  __esModule: true,
  GridStack: ({ children }) => React.createElement(React.Fragment, null, children),
  collisionModeType: {},
  dragModeType: {},
  placeNewComponent: jest.fn(),
}
