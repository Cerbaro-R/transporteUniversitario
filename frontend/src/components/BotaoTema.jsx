import { IconButton, Tooltip } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined'

/**
 * Alterna entre tema claro e escuro. Começa seguindo o sistema; depois do
 * primeiro clique a escolha fica salva no navegador (o MUI guarda sozinho).
 */
export default function BotaoTema({ color = 'inherit' }) {
  const { mode, systemMode, setMode } = useColorScheme()
  if (!mode) return null // ainda carregando a preferência salva

  const atual = mode === 'system' ? systemMode : mode
  const escuro = atual === 'dark'
  const texto = escuro ? 'Usar tema claro' : 'Usar tema escuro'

  return (
    <Tooltip title={texto}>
      <IconButton color={color} aria-label={texto} onClick={() => setMode(escuro ? 'light' : 'dark')}>
        {escuro ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
      </IconButton>
    </Tooltip>
  )
}
