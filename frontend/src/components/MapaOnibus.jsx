import { useEffect, useRef, useState } from 'react'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './MapaOnibus.css'

function temCoordenadas(ponto) {
  return Number.isFinite(ponto?.latitude) && Math.abs(ponto.latitude) <= 90
    && Number.isFinite(ponto?.longitude) && Math.abs(ponto.longitude) <= 180
}

function textoPopup(texto) {
  const elemento = document.createElement('span')
  elemento.textContent = texto
  return elemento
}

export default function MapaOnibus({ pontos, localizacao, pontoSelecionado }) {
  const container = useRef(null)
  const mapa = useRef(null)
  const camadaPontos = useRef(null)
  const onibus = useRef(null)
  const enquadrado = useRef(false)
  const [erroTiles, setErroTiles] = useState(false)

  useEffect(() => {
    const instancia = L.map(container.current, { scrollWheelZoom: false })
    mapa.current = instancia
    camadaPontos.current = L.layerGroup().addTo(instancia)
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instancia)
    tiles.on('tileerror', () => setErroTiles(true))
    tiles.on('tileload', () => setErroTiles(false))
    const observer = new ResizeObserver(() => {
      instancia.invalidateSize()
      const coordenadas = camadaPontos.current.getLayers().map((marcador) => marcador.getLatLng())
      if (onibus.current) coordenadas.push(onibus.current.getLatLng())
      if (coordenadas.length) instancia.fitBounds(coordenadas, { padding: [35, 35], maxZoom: 15 })
    })
    observer.observe(container.current)
    return () => {
      observer.disconnect()
      instancia.remove()
      mapa.current = null
      onibus.current = null
      enquadrado.current = false
    }
  }, [])

  useEffect(() => {
    camadaPontos.current.clearLayers()
    for (const ponto of pontos.filter(temCoordenadas)) {
      const selecionado = ponto.id === Number(pontoSelecionado)
      L.marker([ponto.latitude, ponto.longitude], {
        title: ponto.nome,
        icon: L.divIcon({
          className: `marcador-ponto${selecionado ? ' selecionado' : ''}`,
          html: String(ponto.ordem), iconSize: [30, 30], iconAnchor: [15, 15],
        }),
      }).bindPopup(textoPopup(`${ponto.nome}${selecionado ? ' — ponto selecionado' : ''}`))
        .addTo(camadaPontos.current)
    }
  }, [pontos, pontoSelecionado])

  useEffect(() => {
    if (!temCoordenadas(localizacao)) {
      onibus.current?.remove()
      onibus.current = null
      return
    }
    const posicao = [localizacao.latitude, localizacao.longitude]
    if (onibus.current) onibus.current.setLatLng(posicao)
    else {
      onibus.current = L.marker(posicao, {
        title: 'Ônibus',
        icon: L.divIcon({ className: 'marcador-onibus', html: 'BUS', iconSize: [44, 30], iconAnchor: [22, 15] }),
        zIndexOffset: 1000,
      }).bindPopup(textoPopup('Posição atual do ônibus')).addTo(mapa.current)
    }
  }, [localizacao])

  function enquadrar() {
    const coordenadas = [...pontos, localizacao].filter(temCoordenadas)
      .map((ponto) => [ponto.latitude, ponto.longitude])
    if (coordenadas.length) {
      mapa.current.fitBounds(coordenadas, { padding: [35, 35], maxZoom: 15 })
      enquadrado.current = true
    }
  }

  useEffect(() => {
    if (!enquadrado.current) {
      const coordenadas = [...pontos, localizacao].filter(temCoordenadas)
        .map((ponto) => [ponto.latitude, ponto.longitude])
      if (coordenadas.length) {
        mapa.current.fitBounds(coordenadas, { padding: [35, 35], maxZoom: 15 })
        enquadrado.current = true
      }
    }
  }, [pontos, localizacao])

  const semCoordenadas = !pontos.some(temCoordenadas) && !temCoordenadas(localizacao)
  return (
    <Stack spacing={1.5}>
      {erroTiles && <Alert severity="warning">Não foi possível carregar o mapa de fundo. Verifique sua conexão.</Alert>}
      {semCoordenadas && <Alert severity="info">Nenhuma coordenada disponível para exibir no mapa.</Alert>}
      <Box ref={container} className="mapa-onibus" role="region" aria-label="Mapa do ônibus e pontos de embarque"
        sx={{ height: { xs: 320, sm: 420 }, borderRadius: 1, zIndex: 0 }} />
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <Typography variant="body2" color="text.secondary">BUS: ônibus · Números: pontos de embarque</Typography>
        <Button size="small" onClick={enquadrar} disabled={semCoordenadas}>Enquadrar mapa</Button>
      </Stack>
    </Stack>
  )
}
