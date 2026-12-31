import { createTheme } from '@mui/material/styles'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import OutlinedInput from '@mui/material/OutlinedInput'
import NativeSelect from '@mui/material/NativeSelect'
import Checkbox from '@mui/material/Checkbox'
import Radio from '@mui/material/Radio'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import ReplyRounded from '@mui/icons-material/ReplyRounded'
import type { ComponentPropsWithRef } from 'react'

export const portalTheme = createTheme({
  palette: {
    primary: { main: '#332179', dark: '#251454' },
    secondary: { main: '#ba8b38' },
    error: { main: '#a52134' },
    text: { primary: '#2b2338', secondary: '#5f5564' },
    divider: '#e3d5c4',
    background: { default: '#f8f3e9', paper: '#fffdf9' },
  },
  typography: {
    fontFamily: 'system-ui, "Segoe UI", sans-serif',
    button: { textTransform: 'none', fontWeight: 650 },
  },
  shape: { borderRadius: 9 },
  spacing: 8,
  components: {
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
      styleOverrides: { root: { '&.Mui-focusVisible': { outline: '3px solid #332179', outlineOffset: 3 } } },
    },
    MuiOutlinedInput: {
      styleOverrides: { root: {
        backgroundColor: '#fffdf9',
        '& .MuiOutlinedInput-notchedOutline': { borderColor: '#826d61', borderStyle: 'solid', borderWidth: 1 },
        '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#5f5564' },
        '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#332179', borderWidth: 2 },
        '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: '#a52134' },
        '&.Mui-disabled, &:has(> :disabled)': {
          backgroundColor: '#f4eee6',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: '#aa9b8e', borderWidth: 1 },
        },
      } },
    },
  },
})

export function ActionButton({ type = 'submit', className, ...props }: ComponentPropsWithRef<'button'>) {
  const classes = className?.split(/\s+/) ?? []
  if (classes.some((name) => ['portal-back', 'portal-icon-button', 'portal-bell', 'calendar-team-edit'].includes(name))) {
    return <IconButton {...props} className={className} type={type} color="primary" />
  }
  return <Button {...props} type={type} className={className} disableElevation
    variant={classes.includes('primary') ? 'contained' : classes.includes('secondary') ? 'outlined' : 'text'}
    color={classes.includes('danger') || classes.includes('danger-text') ? 'error' : 'primary'} />
}

export function PortalInput({ ref, type, name, id, value, defaultValue, disabled, readOnly, required, onChange,
  autoComplete, placeholder, ...attrs }: ComponentPropsWithRef<'input'>) {
  if (type === 'checkbox' || type === 'radio') {
    const Control = type === 'checkbox' ? Checkbox : Radio
    const { checked, defaultChecked, ...native } = attrs
    return <Control inputRef={ref} name={name} value={value} checked={checked} defaultChecked={defaultChecked}
      disabled={disabled} readOnly={readOnly} required={required} onChange={onChange} size="small" sx={{ p: 0 }}
      slotProps={{ input: { ...native, id } }} />
  }
  return <OutlinedInput fullWidth size="small" type={type} inputRef={ref} id={id} name={name} value={value}
    defaultValue={defaultValue} disabled={disabled} readOnly={readOnly} required={required} onChange={onChange}
    autoComplete={autoComplete} placeholder={placeholder} error={attrs['aria-invalid'] === true || attrs['aria-invalid'] === 'true'}
    inputProps={attrs} className="material-field" />
}

export function PortalSelect({ ref, value, defaultValue, disabled, required, onChange, children, ...inputProps }: ComponentPropsWithRef<'select'>) {
  return <NativeSelect fullWidth value={value} defaultValue={defaultValue} onChange={onChange} disabled={disabled}
    required={required} inputProps={inputProps} input={<OutlinedInput fullWidth size="small" inputRef={ref}
      error={inputProps['aria-invalid'] === true || inputProps['aria-invalid'] === 'true'} />}
    IconComponent={ExpandMoreRounded} className="material-field">{children}</NativeSelect>
}

export function BackIcon() { return <ReplyRounded fontSize="small" /> }
