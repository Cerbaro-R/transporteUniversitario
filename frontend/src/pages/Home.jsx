import { useEffect, useState } from 'react'
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { useAuth } from '../hooks/useAuth'
import { useAtualizacao } from '../hooks/useAtualizacao'
import MapaOnibus from '../components/MapaOnibus'
import AvisosDashboard from '../components/AvisosDashboard'

const STATUS_VIAGEM = { agendada: 'Agendada', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada' }
const STATUS_ALUNO = {
  confirmado: { texto: 'Confirmado', cor: 'success' },
  pendente: { texto: 'Pendente', cor: 'warning' },
  nao_utilizara: { texto: 'Não utilizará', cor: 'default' },
}
const MOTIVOS = {
  sem_viagem: 'Nenhuma viagem cadastrada para hoje.',
  fora_do_dia: 'A viagem não pertence ao dia de hoje.',
  viagem_inativa: 'O acompanhamento fica disponível durante a viagem.',
  sem_sinal: 'Aguardando o primeiro sinal de GPS.',
  sinal_desatualizado: 'O GPS deixou de enviar atualizações.',
  dados_invalidos: 'O GPS não forneceu uma posição válida.',
}

function Cartao({ titulo, children }) {
  return <Card variant="outlined"><CardContent>
    <Typography component="h2" variant="subtitle1" fontWeight={600} gutterBottom>{titulo}</Typography>
    {children}
  </CardContent></Card>
}

function Acompanhamento({ rotaId, perfil }) {
  const { dados, erro, carregando, recebidoEm, atualizar } = useAtualizacao(`/dashboard?rotaId=${rotaId}`)
  const [pontoEscolhido, setPontoEscolhido] = useState(null)
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(relogio)
  }, [])

  if (carregando) return <CircularProgress aria-label="Carregando dashboard" />
  if (erro) return <Alert severity="error" action={<Button color="inherit" onClick={atualizar}>Tentar novamente</Button>}>
    Localização indisponível no momento. Não foi possível atualizar o dashboard. {erro}
  </Alert>
  if (!dados) return null

  const { rota, viagem, pontos, aluno, monitoramento } = dados
  const pontoPadrao = aluno?.pontoEmbarqueId ?? (perfil === 'organizador' ? pontos[0]?.id : '')
  const pontoPreferido = pontoEscolhido ?? String(pontoPadrao ?? '')
  const pontoId = pontos.some((ponto) => String(ponto.id) === pontoPreferido) ? pontoPreferido : ''
  const ponto = pontos.find((item) => String(item.id) === pontoId)
  // Usa o intervalo informado pelo servidor; não depende de relógios sincronizados.
  const tempoRestante = new Date(monitoramento.expiraEm) - new Date(monitoramento.consultadoEm)
  const disponivel = monitoramento.disponivel && Math.max(0, agora - recebidoEm) < tempoRestante
  const previsaoDoPonto = monitoramento.previsoes.find((item) => item.pontoEmbarqueId === ponto?.id)
  const previsao = disponivel || previsaoDoPonto?.motivo === 'ponto_percorrido' ? previsaoDoPonto : null
  let textoPrevisao = 'Previsão indisponível'
  if (previsao?.motivo === 'ponto_percorrido') textoPrevisao = 'Ônibus já passou pelo ponto'
  else if (disponivel && !ponto) textoPrevisao = 'Selecione um ponto'
  else if (previsao?.minutos === 0) textoPrevisao = 'Próximo ao ponto'
  else if (previsao?.minutos != null) textoPrevisao = `Cerca de ${previsao.minutos} min`
  const statusAluno = aluno ? STATUS_ALUNO[aluno.status] : null
  const pontoCheckin = pontos.find((item) => item.id === aluno?.pontoEmbarqueId)

  return <Stack spacing={3}>
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' } }}>
      <Cartao titulo="Status do ônibus">
        <Chip label={viagem ? STATUS_VIAGEM[viagem.status] : 'Sem viagem hoje'} color={viagem?.status === 'em_andamento' ? 'success' : 'default'} sx={{ mb: 1 }} />
        <Typography>Saída: {rota.horarioSaida.slice(0, 5)}{rota.horarioRetorno ? ` · Retorno: ${rota.horarioRetorno.slice(0, 5)}` : ''}</Typography>
        <Typography variant="body2" color="text.secondary">{disponivel ? 'GPS ativo' : 'GPS indisponível'}</Typography>
        {monitoramento.ultimaAtualizacao && <Typography variant="body2" color="text.secondary">
          Último sinal: {new Date(monitoramento.ultimaAtualizacao).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
        </Typography>}
      </Cartao>
      <Cartao titulo="Previsão de chegada">
        <Typography variant="h5" component="p" sx={{ mb: 1 }} aria-live="polite">{textoPrevisao}</Typography>
        <Typography>{ponto?.nome ?? 'Nenhum ponto selecionado'}</Typography>
        {previsao?.motivo === 'sem_velocidade' && <Typography variant="body2">Ônibus parado ou velocidade não informada.</Typography>}
        {previsao?.motivo === 'ponto_sem_coordenadas' && <Typography variant="body2">Este ponto não possui coordenadas válidas.</Typography>}
        {previsao?.distanciaKm != null && <Typography variant="body2" color="text.secondary">Distância em linha reta: {previsao.distanciaKm.toLocaleString('pt-BR')} km</Typography>}
      </Cartao>
      <Cartao titulo={perfil === 'aluno' ? 'Seu check-in' : 'Viagem de hoje'}>
        {perfil === 'aluno' && viagem && statusAluno ? <>
          <Chip label={statusAluno.texto} color={statusAluno.cor} sx={{ mb: 1 }} />
          {pontoCheckin && <Typography>{aluno.origemPonto === 'padrao' ? 'Ponto padrão' : 'Embarque'}: {pontoCheckin.nome}</Typography>}
          {aluno.status === 'confirmado' && <Typography>Retorno no ônibus: {aluno.retorna ? 'Sim' : 'Não'}</Typography>}
          {aluno.status === 'pendente' && <Typography>Nenhuma confirmação registrada para esta viagem.</Typography>}
          <Typography variant="body2" color="text.secondary">Check-in {aluno.prazoEncerrado ? 'encerrado às' : 'até'} {rota.prazoCheckin.slice(0, 5)}.</Typography>
        </> : <Typography>{viagem ? `Viagem #${viagem.id} · ${dados.data.split('-').reverse().join('/')}` : 'Nenhuma viagem cadastrada para hoje.'}</Typography>}
      </Cartao>
    </Box>

    <Card variant="outlined"><CardContent>
      <Typography variant="h6" component="h2" gutterBottom>Acompanhar ônibus</Typography>
      {!disponivel && <Alert severity="warning" sx={{ mb: 2 }}>
        Localização indisponível no momento. {MOTIVOS[monitoramento.motivo ?? 'sinal_desatualizado']}
      </Alert>}
      <TextField select label="Ponto para previsão" value={pontoId} onChange={(event) => setPontoEscolhido(event.target.value)}
        helperText="A seleção consulta a previsão e não altera seu check-in." sx={{ mb: 2 }} disabled={!pontos.length}>
        <MenuItem value="">Selecione um ponto</MenuItem>
        {pontos.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.nome}</MenuItem>)}
      </TextField>
      <MapaOnibus pontos={pontos} localizacao={disponivel ? monitoramento.localizacao : null} pontoSelecionado={pontoId} />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Atualização automática a cada 5 segundos. A estimativa usa distância em linha reta e velocidade atual;
        não considera trânsito, paradas ou o trajeto pelas ruas.
      </Typography>
    </CardContent></Card>
  </Stack>
}

export default function Home() {
  const { usuario } = useAuth()
  const { dados: rotas, erro, carregando, atualizar } = useAtualizacao('/dashboard/rotas', 15000)
  const [rotaEscolhida, setRotaEscolhida] = useState('')
  const rotaId = rotas?.some((rota) => String(rota.id) === rotaEscolhida) ? rotaEscolhida : String(rotas?.[0]?.id ?? '')

  return <Box>
    <Typography variant="h5" component="h1" gutterBottom>Olá, {usuario.nome.split(' ')[0]}!</Typography>
    <Typography color="text.secondary" sx={{ mb: 3 }}>Acompanhe sua viagem e os avisos do transporte.</Typography>
    {carregando && <CircularProgress aria-label="Carregando rotas" />}
    {erro && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={atualizar}>Tentar novamente</Button>}>
      Localização indisponível no momento. {erro}
    </Alert>}
    {!carregando && !erro && !rotas?.length && <Alert severity="info" sx={{ mb: 2 }}>
      {usuario.perfil === 'aluno' ? 'Você ainda não está vinculado a uma rota ativa. Consulte o organizador.' : 'Nenhuma rota ativa sob sua responsabilidade.'}
    </Alert>}
    {rotas?.length > 0 && <TextField select label="Rota" value={rotaId} onChange={(event) => setRotaEscolhida(event.target.value)} sx={{ maxWidth: 620, mb: 3 }}>
      {rotas.map((rota) => <MenuItem key={rota.id} value={String(rota.id)}>{rota.nome}</MenuItem>)}
    </TextField>}
    <Box sx={{ display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: { xs: '1fr', xl: 'minmax(0, 3fr) minmax(280px, 1fr)' } }}>
      {rotaId && <Acompanhamento key={rotaId} rotaId={rotaId} perfil={usuario.perfil} />}
      <AvisosDashboard rotaId={rotaId} />
    </Box>
  </Box>
}
