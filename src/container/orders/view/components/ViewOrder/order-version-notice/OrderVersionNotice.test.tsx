import { useQuery } from '@apollo/client'
import { render, screen } from '@testing-library/react'
import React from 'react'

import { OrderVersionNotice } from '.'

jest.mock('@apollo/client', () => ({ gql: () => null, useQuery: jest.fn() }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
const answer = (links: unknown) => { (useQuery as jest.Mock).mockReturnValue({ data: links ? { saleVersionLinks: links } : undefined }) }

describe('OrderVersionNotice', () => {
  it('en la original: dice que no se cobre otra vez y abre la vigente', () => {
    answer({ replacedBy: 'T-1-V2', replaces: null }); render(<OrderVersionNotice reference='T-1' fullyRefunded />)
    expect(screen.getByRole('status')).toHaveTextContent('No la cobres otra vez'); expect(screen.getByRole('link')).toHaveAttribute('href', '/orders/T-1-V2')
  })
  it('en la vigente: enlaza la original', () => {
    answer({ replacedBy: null, replaces: 'T-1' }); render(<OrderVersionNotice reference='T-1-V2' fullyRefunded={false} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/orders/T-1')
  })
  it('una venta normal no consulta ni muestra nada', () => {
    answer(null); const { container } = render(<OrderVersionNotice reference='T-1' fullyRefunded={false} />)
    expect(container).toBeEmptyDOMElement(); expect((useQuery as jest.Mock).mock.lastCall?.[1]).toMatchObject({ skip: true })
  })
})
