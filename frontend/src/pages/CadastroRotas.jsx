import { useCallback, useEffect, useState } from 'react'
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress,
  Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack,
  TextField, Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '../services/api'

const FORM_VAZIO = {
  nome: '',
  horarioSaida: '',
  horarioRetorno: '',
  prazoCheckin: '',
  pontos: [''],
}

function formatarData(data) {
  const [ano, mes, dia] = String(data).slice(0, 10).split('-')
  return `${dia}/${mes}/${ano}`
}

// Organizador cadastra rotas, inicia a viagem do dia e exibe o QR code
export default function CadastroRotas() {
  const [data, setData] = useState(null)
  const [rotas, setRotas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [iniciando, setIniciando] = useState(null) // rotaId em andamento
  const [mensagem, setMensagem] = useState(null) // { tipo, texto }
  const [qrAberto, setQrAberto] = useState(null)

  const [formAberto, setFormAberto] = useState(false)
  const [form, setForm] = useState(FORM_VAZIO)
  const [erroForm, setErroForm] = useState(null)
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const resposta = await api('/viagens/hoje')
      setData(resposta.data)
      setRotas(resposta.rotas)
    } catch (err) {
      setMensagem({ tipo: 'error', texto: err.message })
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  // ---- Viagem do dia ----
  async function iniciarViagem(rota) {
    setIniciando(rota.rotaId)
    setMensagem(null)
    try {
      const nova = await api('/viagens', { method: 'POST', body: { rotaId: rota.rotaId } })
      setRotas((lista) =>
        lista.map((r) =>
          r.rotaId === rota.rotaId ? { ...r, viagemId: nova.viagemId, qrToken: nova.qrToken } : r
        )
      )
      setQrAberto({ ...rota, viagemId: nova.viagemId, qrToken: nova.qrToken })
    } catch (err) {
      setMensagem({ tipo: 'error', texto: err.message })
    } finally {
      setIniciando(null)
    }
  }

  // ---- Formulário de nova rota ----
  function abrirForm() {
    setForm(FORM_VAZIO)
    setErroForm(null)
    setFormAberto(true)
  }

  function mudarCampo(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  function mudarPonto(indice, valor) {
    setForm((f) => ({ ...f, pontos: f.pontos.map((p, i) => (i === indice ? valor : p)) }))
  }

  function adicionarPonto() {
    setForm((f) => ({ ...f, pontos: [...f.pontos, ''] }))
  }

  function removerPonto(indice) {
    setForm((f) => ({ ...f, pontos: f.pontos.filter((_, i) => i !== indice) }))
  }

  async function salvarRota() {
    const nome = form.nome.trim()
    const pontos = form.pontos.map((p) => p.trim()).filter(Boolean)

    if (!nome) {
      setErroForm('Informe o nome da rota.')
      return
    }
    if (!form.horarioSaida) {
      setErroForm('Informe o horário de saída.')
      return
    }
    if (!form.prazoCheckin) {
      setErroForm('Informe o prazo do check-in.')
      return
    }
    if (pontos.length === 0) {
      setErroForm('Cadastre ao menos um ponto de embarque.')
      return
    }

    setErroForm(null)
    setSalvando(true)
    try {
      await api('/rotas', {
        method: 'POST',
        body: {
          nome: nome,
          horarioSaida: form.horarioSaida,
          horarioRetorno: form.horarioRetorno || null,
          prazoCheckin: form.prazoCheckin,
          pontos: pontos,
        },
      })
      setFormAberto(false)
      setMensagem({ tipo: 'success', texto: `Rota "${nome}" cadastrada.` })
      await carregar()
    } catch (err) {
      setErroForm(err.message)
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <Box sx={{ textAlign: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    )
  }

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 3 }}>
        <Box>
          <Typography variant="h5" component="h1" gutterBottom>
            Rotas
          </Typography>
          <Typography color="text.secondary">
            {data ? `${formatarData(data)} — ` : ''}cadastre rotas, inicie a viagem do dia e mostre o QR code aos alunos.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={abrirForm} sx={{ flexShrink: 0 }}>
          Nova rota
        </Button>
      </Box>

      {mensagem && <Alert severity={mensagem.tipo} sx={{ mb: 2 }}>{mensagem.texto}</Alert>}
      {rotas.length === 0 && !mensagem && <Alert severity="info">Nenhuma rota cadastrada.</Alert>}

      <Stack spacing={2}>
        {rotas.map((rota) => (
          <Card key={rota.rotaId} variant="outlined">
            <CardContent
              sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}
            >
              <Box>
                <Typography variant="subtitle1">{rota.rotaNome}</Typography>
                <Chip
                  size="small"
                  sx={{ mt: 0.5 }}
                  color={rota.viagemId ? 'success' : 'default'}
                  label={rota.viagemId ? 'Viagem iniciada' : 'Não iniciada'}
                />
              </Box>
              {rota.viagemId ? (
                <Button variant="contained" onClick={() => setQrAberto(rota)}>
                  Ver QR code
                </Button>
              ) : (
                <Button
                  variant="outlined"
                  onClick={() => iniciarViagem(rota)}
                  disabled={iniciando === rota.rotaId}
                >
                  {iniciando === rota.rotaId ? 'Iniciando...' : 'Iniciar viagem de hoje'}
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>

      {/* Dialog: nova rota */}
      <Dialog open={formAberto} onClose={() => !salvando && setFormAberto(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Nova rota</DialogTitle>
        <DialogContent>
          {erroForm && <Alert severity="error" sx={{ mb: 2 }}>{erroForm}</Alert>}

          <TextField
            fullWidth
            label="Nome da rota"
            value={form.nome}
            onChange={(e) => mudarCampo('nome', e.target.value)}
            sx={{ mt: 1, mb: 2 }}
            disabled={salvando}
          />

          <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
            <TextField
              type="time"
              label="Horário de saída"
              value={form.horarioSaida}
              onChange={(e) => mudarCampo('horarioSaida', e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ flex: 1, minWidth: 140 }}
              disabled={salvando}
            />
            <TextField
              type="time"
              label="Horário de retorno (opcional)"
              value={form.horarioRetorno}
              onChange={(e) => mudarCampo('horarioRetorno', e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ flex: 1, minWidth: 140 }}
              disabled={salvando}
            />
            <TextField
              type="time"
              label="Prazo do check-in"
              value={form.prazoCheckin}
              onChange={(e) => mudarCampo('prazoCheckin', e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ flex: 1, minWidth: 140 }}
              disabled={salvando}
            />
          </Box>

          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Pontos de embarque (na ordem do trajeto)
          </Typography>
          <Stack spacing={1.5}>
            {form.pontos.map((ponto, indice) => (
              <Box key={indice} sx={{ display: 'flex', gap: 1 }}>
                <TextField
                  fullWidth
                  size="small"
                  label={`Ponto ${indice + 1}`}
                  value={ponto}
                  onChange={(e) => mudarPonto(indice, e.target.value)}
                  disabled={salvando}
                />
                <IconButton
                  aria-label="Remover ponto"
                  onClick={() => removerPonto(indice)}
                  disabled={salvando || form.pontos.length === 1}
                >
                  <DeleteOutlinedIcon />
                </IconButton>
              </Box>
            ))}
          </Stack>
          <Button startIcon={<AddIcon />} onClick={adicionarPonto} disabled={salvando} sx={{ mt: 1.5 }}>
            Adicionar ponto
          </Button>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFormAberto(false)} disabled={salvando}>Cancelar</Button>
          <Button variant="contained" onClick={salvarRota} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Cadastrar rota'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: QR code */}
      <Dialog open={Boolean(qrAberto)} onClose={() => setQrAberto(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{qrAberto?.rotaNome}</DialogTitle>
        <DialogContent sx={{ textAlign: 'center' }}>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {data ? formatarData(data) : ''}
          </Typography>
          {/* Fundo branco: o QR precisa de contraste para ser lido no tema escuro */}
          <Box sx={{ bgcolor: '#fff', p: 2, display: 'inline-block', borderRadius: 1 }}>
            {qrAberto && <QRCodeSVG value={qrAberto.qrToken} size={240} />}
          </Box>
          {/* Só para testes sem câmera (campo "digite o código"); remover depois */}
          <Typography variant="caption" sx={{ display: 'block', mt: 2, wordBreak: 'break-all', fontFamily: 'monospace' }}>
            {qrAberto?.qrToken}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setQrAberto(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}