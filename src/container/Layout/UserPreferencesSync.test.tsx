import { act, render } from '@testing-library/react'
import React, { type ContextType } from 'react'

import { Context } from '../../context/Context'
import { normalizeVisualPreferences, publishVisualPreferences } from '../../utils/preferences/userPreferences'
import { UserPreferencesSync } from './UserPreferencesSync'

const mockRefetch = jest.fn()
const mockConfigurations = [{ key: 'toastPosition', value: 'bottom-right' }]
jest.mock('npm-pkg-hook', () => ({
  ConfigurationScope: { USER: 'USER' },
  useGetConfigurations: () => ({ configurations: mockConfigurations, loading: false, refetch: mockRefetch })
}))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

describe('UserPreferencesSync — posición de los avisos', () => {
  it('aplica la guardada, la vista previa y restablece al cerrar sesión', () => {
    const setToastPosition = jest.fn()
    const { unmount } = render(
      <Context.Provider value={{ setToastPosition } as unknown as ContextType<typeof Context>}>
        <UserPreferencesSync />
      </Context.Provider>
    )
    expect(setToastPosition).toHaveBeenLastCalledWith('bottom-right')

    act(() => { publishVisualPreferences({ ...normalizeVisualPreferences(null), toastPosition: 'top-left' }) })
    expect(setToastPosition).toHaveBeenLastCalledWith('top-left')

    unmount()
    expect(setToastPosition).toHaveBeenLastCalledWith('bottom-left')
  })
})
