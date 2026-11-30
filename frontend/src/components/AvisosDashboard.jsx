import { Alert, Card, CardContent, CircularProgress, Divider, Stack, Typography } from '@mui/material'
import { useAtualizacao } from '../hooks/useAtualizacao'

export default function AvisosDashboard({ rotaId }) {
  const { dados: avisos, erro, carregando } = useAtualizacao(
    rotaId ? `/avisos?rotaId=${rotaId}` : '/avisos?gerais=true'
  )
  return (
    <Card variant="outlined" sx={{ height: 'fit-content' }}>
      <CardContent>
        <Typography variant="h6" component="h2" gutterBottom>Avisos do organizador</Typography>
        {carregando && <CircularProgress size={24} aria-label="Carregando avisos" />}
        {erro && <Alert severity="error">Não foi possível atualizar os avisos. {erro}</Alert>}
        {!carregando && !erro && !avisos?.length && <Typography color="text.secondary">Nenhum aviso publicado.</Typography>}
        <Stack spacing={2} divider={<Divider />} sx={{ maxHeight: 520, overflowY: 'auto' }}>
          {avisos?.map((aviso) => (
            <Stack key={aviso.id} spacing={0.5}>
              <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{aviso.mensagem}</Typography>
              <Typography variant="body2" color="text.secondary">
                {aviso.autor?.nome ?? 'Organizador'} · {aviso.rotaId ? 'Aviso da rota' : 'Aviso geral'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {new Date(aviso.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </CardContent>
    </Card>
  )
}
