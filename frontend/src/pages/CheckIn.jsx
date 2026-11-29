import { useState } from 'react'
import { Scanner } from '@yudiel/react-qr-scanner'
import {
  Alert, Box, Button, Card, CardContent, CircularProgress,
  FormControlLabel, MenuItem, Switch, TextField, Typography,
} from '@mui/material'
import { api } from '../services/api'

// RF06/RF07 — Aluno lê o QR code do dia, confirma presença e informa se volta no ônibus
export default function CheckIn() {
  const [etapa, setEtapa] = useState('escaneando') // escaneando | validando | confirmar | concluido
  const [codigo, setCodigo] = useState(null)
  const [viagem, setViagem] = useState(null) // { rota, pontos, pontoPadraoId, ... }
  const [pontoId, setPontoId] = useState('')
  const [retorna, setRetorna] = useState(true)
  const [mensagem, setMensagem] = useState(null)
  const [enviando, setEnviando] = useState(false)

  async function handleScan(resultados) {
    const valor = resultados?.[0]?.rawValue
    if (!valor || etapa !== 'escaneando') return // evita ler várias vezes seguidas

    setEtapa('validando')
    setMensagem(null)
    try {
      const dados = await api('/checkins/validar', { method: 'POST', body: { codigo: valor } })
      setCodigo(valor)
      setViagem(dados)
      setPontoId(dados.pontoEmbarqueId || dados.pontoPadraoId || '')
      setRetorna(dados.retorna ?? true)
      setEtapa('confirmar')
    } catch (err) {
      setMensagem({ tipo: 'error', texto: err.message || 'QR code inválido.' })
      setEtapa('escaneando')
    }
  }

  async function handleConfirmar() {
    setEnviando(true)
    setMensagem(null)
    try {
      await api('/checkins/presenca', {
        method: 'POST',
        body: { codigo, pontoEmbarqueId: Number(pontoId), retorna },
      })
      setEtapa('concluido')
    } catch (err) {
      setMensagem({ tipo: 'error', texto: err.message })
    } finally {
      setEnviando(false)
    }
  }

  function reiniciar() {
    setCodigo(null)
    setViagem(null)
    setMensagem(null)
    setEtapa('escaneando')
  }

  return (
    <Box sx={{ maxWidth: 480 }}>
      <Typography variant="h5" component="h1" gutterBottom>
        Check-in
      </Typography>

      {mensagem && <Alert severity={mensagem.tipo} sx={{ mb: 2 }}>{mensagem.texto}</Alert>}

      {etapa === 'escaneando' && (
        <>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Aponte a câmera para o QR code do ônibus.
          </Typography>
          <Box sx={{ borderRadius: 2, overflow: 'hidden' }}>
            <Scanner
              onScan={handleScan}
              onError={() =>
                setMensagem({ tipo: 'error', texto: 'Não foi possível acessar a câmera. Verifique a permissão do navegador.' })
              }
              constraints={{ facingMode: 'environment' }}
              formats={['qr_code']}
            />
          </Box>
        </>
      )}

      {etapa === 'validando' && (
        <Box sx={{ textAlign: 'center', py: 6 }}>
          <CircularProgress />
          <Typography sx={{ mt: 2 }}>Validando QR code...</Typography>
        </Box>
      )}

      {etapa === 'confirmar' && viagem && (
        <Card variant="outlined">
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Alert severity="success" sx={{ mb: 2 }}>
              QR válido! Rota: {viagem.rota.nome}
            </Alert>

            <TextField
              select
              fullWidth
              label="Ponto de embarque"
              value={pontoId}
              onChange={(e) => setPontoId(e.target.value)}
              sx={{ mb: 2 }}
            >
              {viagem.pontos.map((p) => (
                <MenuItem key={p.id} value={p.id}>{p.nome}</MenuItem>
              ))}
            </TextField>

            <FormControlLabel
              control={<Switch checked={retorna} onChange={(e) => setRetorna(e.target.checked)} />}
              label="Vou voltar com o ônibus"
              sx={{ mb: 2, display: 'block' }}
            />

            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button variant="contained" onClick={handleConfirmar} disabled={!pontoId || enviando}>
                Confirmar presença
              </Button>
              <Button onClick={reiniciar} disabled={enviando}>Cancelar</Button>
            </Box>
          </CardContent>
        </Card>
      )}

      {etapa === 'concluido' && (
        <Card variant="outlined">
          <CardContent>
            <Alert severity="success" sx={{ mb: 2 }}>
              Presença confirmada! {retorna ? 'Você volta com o ônibus.' : 'Você não volta com o ônibus.'}
            </Alert>
            <Button onClick={reiniciar}>Ler outro QR code</Button>
          </CardContent>
        </Card>
      )}
    </Box>
  )
}