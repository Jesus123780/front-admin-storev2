import {
  fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { StepLegal } from './StepLegal'
import { StepThree } from './StepThree'

// jsdom no implementa scrollIntoView y NewSelect lo usa al abrir la lista.
beforeAll(() => { Element.prototype.scrollIntoView = jest.fn() })

const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent

describe('alta del comercio: responsabilidades opcionales', () => {
  it('StepLegal: los selectores opcionales se pueden limpiar y vuelven a sin declarar', () => {
    const setField = jest.fn()
    render(<StepLegal
      dataForm={{ personType: 'NATURAL', documentType: 'CC', taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'true', incResponsible: 'false' }}
      setField={setField}
    />)
    // Tipo de documento y régimen son obligatorios: solo los dos opcionales ofrecen limpiar.
    const clear = screen.getAllByRole('button', { name: 'Limpiar selección', hidden: true })
    expect(clear).toHaveLength(2)
    fireEvent.click(clear[0])
    expect(setField).toHaveBeenLastCalledWith('vatResponsible', '')
    fireEvent.click(clear[1])
    expect(setField).toHaveBeenLastCalledWith('incResponsible', '')
  })

  it('StepThree: muestra lo declarado; "¿Cobras IVA?" solo en Régimen Simple', () => {
    const { unmount } = render(<StepThree dataForm={{ personType: 'NATURAL', taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'true' }} />)
    expect(valueOf('¿Cobras IVA?')).toBe('No: solo tienda pequeña, minimercado, micromercado o peluquería')
    expect(valueOf('¿Cobras impuesto al consumo?')).toBe('Sí, cobro impuesto al consumo')
    unmount()
    render(<StepThree dataForm={{ personType: 'NATURAL', taxRegime: 'RESPONSABLE_IVA', vatResponsible: '', incResponsible: '' }} />)
    expect(screen.queryByText('¿Cobras IVA?')).not.toBeInTheDocument()
    expect(valueOf('¿Cobras impuesto al consumo?')).toBe('Sin declarar')
  })

  it('StepThree: en Régimen Simple sin elegir queda "Sin declarar"', () => {
    render(<StepThree dataForm={{ personType: 'JURIDICA', taxRegime: 'REGIMEN_SIMPLE' }} />)
    expect(valueOf('¿Cobras IVA?')).toBe('Sin declarar')
    expect(valueOf('¿Cobras impuesto al consumo?')).toBe('Sin declarar')
  })
})

describe('alta del comercio: aceptación de documentos', () => {
  const saved = { terms: process.env.NEXT_PUBLIC_TERMS_URL, privacy: process.env.NEXT_PUBLIC_PRIVACY_URL }
  const set = (terms: string, privacy: string) => {
    process.env.NEXT_PUBLIC_TERMS_URL = terms
    process.env.NEXT_PUBLIC_PRIVACY_URL = privacy
  }
  afterAll(() => { set(saved.terms ?? '', saved.privacy ?? '') })

  it.each([['', ''], ['#', '#'], ['https://sitio.co/terminos', '']])('con «%s» y «%s» no deja aceptar y dice cómo seguir', (terms, privacy) => {
    set(terms, privacy)
    render(<StepThree />)
    expect(document.getElementById('merchant-acceptAll')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('no están publicados')
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/\d+\?text=/))
  })

  it('con las dos direcciones enlaza los documentos y deja aceptar', () => {
    set('https://sitio.co/terminos', 'https://sitio.co/privacidad')
    render(<StepThree />)
    expect(document.getElementById('merchant-acceptAll')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'términos y condiciones de uso' })).toHaveAttribute('href', 'https://sitio.co/terminos')
    expect(screen.getByRole('link', { name: 'política de privacidad' })).toHaveAttribute('href', 'https://sitio.co/privacidad')
  })
})
