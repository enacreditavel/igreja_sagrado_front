import { ActionButton, PortalSelect } from './portalTheme'
import { useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import { organizationKinds } from './organizations'
import { membershipRoleLabel, organizationType } from './participation'
import type { Membership, Organization } from './participation'

export function OrganizationPicker({ options, value, onChange, disabled, required }: {
  options: Organization[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
  required?: boolean
}) {
  if (options.length >= 18) return <Autocomplete size="small" fullWidth options={options}
    disabled={disabled} value={options.find((option) => option.id === value) ?? null}
    getOptionLabel={(option) => option.name} getOptionKey={(option) => option.id}
    isOptionEqualToValue={(option, selected) => option.id === selected.id}
    onChange={(_, option) => onChange(option?.id ?? '')}
    noOptionsText="Nenhuma organização encontrada" clearText="Limpar" openText="Abrir opções" closeText="Fechar opções"
    renderInput={(params) => <TextField {...params} label="Organização" required={required} className="material-autocomplete" />} />

  return <label className="field">Organização
    <PortalSelect value={value} disabled={disabled || options.length === 0} required={required}
      onChange={(event) => onChange(event.target.value)}>
      <option value="">{options.length ? 'Selecione uma organização' : 'Nenhuma opção disponível'}</option>
      {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </PortalSelect>
  </label>
}

export function OrganizationChoices({ organizations, selectedIds, onToggle, hint }: {
  organizations: Organization[]
  selectedIds: string[]
  onToggle: (id: string, checked: boolean) => void
  hint: string
}) {
  const [type, setType] = useState('')
  const [candidate, setCandidate] = useState('')
  const available = organizations.filter((item) => item.type === type && !selectedIds.includes(item.id))
  const selected = organizations.filter((item) => selectedIds.includes(item.id))

  return (
    <fieldset className="organization-picker">
      <legend>Organizações (opcional)</legend>
      <p className="field-hint">Se você participa de mais de uma organização, pode selecionar todas. Você também pode pular esta etapa.</p>
      <p className="field-hint">{hint}</p>
      <label className="field">Tipo de organização
        <PortalSelect value={type} onChange={(event) => { setType(event.target.value); setCandidate('') }}>
          <option value="">Selecione um tipo</option>
          {organizationKinds.map((kind) => <option key={kind} value={kind}>{organizationType(kind)}</option>)}
        </PortalSelect>
      </label>
      {type && (
        <>
          <OrganizationPicker options={available} value={candidate} onChange={setCandidate} />
          <ActionButton className="secondary" type="button" disabled={!available.some((item) => item.id === candidate)} onClick={() => {
            onToggle(candidate, true)
            setCandidate('')
          }}>Adicionar organização</ActionButton>
        </>
      )}
      {selected.length > 0 && (
        <ul className="organization-selection" aria-label="Organizações selecionadas">
          {selected.map((item) => (
            <li key={item.id}>
              <span>{item.name} · {organizationType(item.type)}</span>
              <ActionButton type="button" className="secondary" aria-label={`Remover ${item.name}`}
                onClick={() => onToggle(item.id, false)}>Remover</ActionButton>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  )
}

export function MembershipList({ memberships }: { memberships: Membership[] }) {
  if (memberships.length === 0) return <p className="field-hint">Nenhum vínculo com organizações.</p>

  return (
    <ul className="membership-list">
      {memberships.map(({ id, organization, status, role }) => (
        <li key={id}>
          <strong>{organization.name}</strong>
          <span>{organizationType(organization.type)} · {status === 'APPROVED' ? 'Vínculo ativo' : 'Solicitação pendente'}
            {role && status === 'APPROVED' ? ` · ${membershipRoleLabel(role, organization.type)}` : ''}</span>
        </li>
      ))}
    </ul>
  )
}
