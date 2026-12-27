import React from 'react'

/** Dobles de pkg-components para las pruebas del asistente: mismos nombres accesibles, sin estilos. */
export const pkgComponentsMock = {
  getGlobalStyle: (token: string) => `var(${token})`,
  Button: ({ children, primary, neutral, border, color, size, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, neutral?: boolean, border?: string, size?: string }) => { void primary; void neutral; void border; void color; void size; return <button {...props}>{children}</button> },
  CheckboxCube: ({ checked, label, onChange, disabled, id }: { checked: boolean, label: React.ReactNode, id: string, disabled?: boolean, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }) => (
    <label><input checked={checked} disabled={disabled} id={id} type='checkbox' onChange={onChange} />{label}</label>
  ),
  Checkbox: ({ checked, label, onChange, disabled }: { checked: boolean, label: string, disabled?: boolean, onChange: () => void }) => (
    <label><input checked={checked} disabled={disabled} type='checkbox' onChange={onChange} />{label}</label>
  ),
  formatExactMoney: (value: string) => `$ ${value}`,
  formatNumber: (value: number) => String(value),
  Icon: () => null,
  InputDate: ({ label, date, disabled, onChange }: { label: string, date?: Date | null, disabled?: boolean, onChange: (date: Date) => void }) => (
    <input aria-label={label} disabled={disabled} type='date' value={date ? date.toLocaleDateString('sv-SE') : ''} onChange={event => onChange(new Date(`${event.target.value}T12:00:00`))} />
  ),
  InputHooks: ({ title, value, onChange, disabled, errorMessage, 'aria-label': label }: { title: string, value: string, disabled?: boolean, errorMessage?: string, 'aria-label'?: string, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }) => (
    <><input aria-invalid={Boolean(errorMessage)} aria-label={label ?? title} disabled={disabled} value={value} onChange={onChange} />{errorMessage && <span>{errorMessage}</span>}</>
  ),
  NewSelect: ({ options = [], value, onValueChange, ariaLabel, disabled, errorMessage }: { errorMessage?: string | null, options: Array<{ value: string, label: string }>, value: string, onValueChange: (value: string) => void, ariaLabel: string, disabled?: boolean }) => (
    <><select aria-invalid={Boolean(errorMessage)} aria-label={ariaLabel} disabled={disabled} value={value} onChange={event => onValueChange(event.target.value)}>
      <option value=''>Selecciona…</option>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>{errorMessage && <span>{errorMessage}</span>}</>
  ),
  InputQuery: ({ dataForm, handleChange, placeholder, ...props }: { dataForm: { search: string }, placeholder: string, handleChange: (event: React.ChangeEvent<HTMLInputElement>) => void }) => (
    <input {...props} placeholder={placeholder} value={dataForm.search} onChange={handleChange} />
  ),
  Options: ({ label, children, active, handleClick, endAdornment }: { label: React.ReactNode, children: React.ReactNode, active: boolean, endAdornment?: React.ReactNode, handleClick: (index: number) => void }) => (
    <div>
      <button aria-expanded={active} type='button' onClick={() => handleClick(0)}>{label}{endAdornment}</button>
      {/* Como el real: cerrado sigue montado, pero oculto e inerte. */}
      <div hidden={!active} ref={node => { node?.toggleAttribute('inert', !active) }} role='group'>{children}</div>
    </div>
  ),
  SegmentedControl: ({ options, value, onChange, ariaLabel }: { options: Array<{ value: string, label: string, count?: number | null }>, value: string, ariaLabel: string, onChange: (value: string) => void }) => (
    <div aria-label={ariaLabel} role='radiogroup'>
      {options.map(option => (
        <button aria-checked={option.value === value} key={option.value} role='radio' type='button' onClick={() => onChange(option.value)}>
          {option.label}{option.count === null || option.count === undefined ? '' : ` (${option.count})`}
        </button>
      ))}
    </div>
  ),
  AlertInfo: ({ title, message, actions, role }: { title?: string, message: string, actions?: React.ReactNode, role?: string }) => (
    <div aria-label={role === 'group' ? title : undefined} role={role ?? 'status'}>{title && <strong>{title}</strong>}<span>{message}</span>{actions}</div>
  ),
  ProcessStepper: ({ steps, ariaLabel, onSelect }: { steps: ReadonlyArray<{ id: string, label: string, status: string, reason?: string, selectable?: boolean }>, ariaLabel?: string, onSelect?: (id: string) => void }) => (
    <ol aria-label={ariaLabel}>
      {steps.map(({ id, label, status, reason, selectable }) => (
        <li aria-current={status === 'current' ? 'step' : undefined} data-status={status} key={id}>
          {onSelect && status !== 'blocked' && (selectable ?? status !== 'pending') ? <button type='button' onClick={() => onSelect(id)}>{label}</button> : label}
          {status === 'blocked' && <span>{reason}</span>}
        </li>
      ))}
    </ol>
  ),
  Skeleton: () => null,
  SearchBar: ({ value, handleChange, ariaLabel, placeholder }: { value: string, ariaLabel: string, placeholder?: string, handleChange: (value: string) => void }) => (
    <input aria-label={ariaLabel} placeholder={placeholder} type='search' value={value} onChange={event => handleChange(event.target.value)} />
  ),
  Section: ({ children, className }: { children: React.ReactNode, className?: string }) => <div className={className} role='row'>{children}</div>,
  Table: ({ data = [], titles, renderBody }: { data?: unknown[], titles: Array<{ name: string, render?: () => React.ReactNode }>, renderBody: (data: unknown[], titles: unknown[], first: number) => React.ReactNode }) => (
    <div role='table'>
      <div role='row'>{titles.map((title, index) => <span key={index} role='columnheader'>{title.name}{title.render?.()}</span>)}</div>
      {renderBody(data, titles, 0)}
    </div>
  ),
  TableCell: ({ children }: { children: React.ReactNode }) => <div role='gridcell'>{children}</div>,
  NumberFormat: ({ value }: { value: string }) => <span>{`$${value}`}</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children, as, weight, color, size, ...props }: React.HTMLAttributes<HTMLSpanElement> & { as?: string, weight?: string, color?: string, size?: string }) => {
    void as; void weight; void color; void size
    return <span {...props}>{children}</span>
  }
}
