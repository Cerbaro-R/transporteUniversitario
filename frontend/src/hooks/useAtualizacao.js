import { useEffect, useState } from 'react'
import { api } from '../services/api'

// Polling sem requisições sobrepostas. Ao trocar de rota, ignora a resposta anterior.
export function useAtualizacao(caminho, intervalo = 5000) {
  const [estado, setEstado] = useState({ caminho: null, dados: null, erro: '', carregando: true })
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    if (!caminho) return
    let ativo = true
    let proxima
    let limite
    let controller

    async function carregar() {
      controller = new AbortController()
      limite = setTimeout(() => controller.abort(), 10000)
      try {
        const dados = await api(caminho, { signal: controller.signal })
        if (ativo) setEstado({ caminho, tentativa, dados, erro: '', carregando: false, recebidoEm: Date.now() })
      } catch (err) {
        if (ativo) setEstado({ caminho, tentativa, dados: null, erro: err.message, carregando: false })
      } finally {
        clearTimeout(limite)
        if (ativo) proxima = setTimeout(carregar, intervalo)
      }
    }
    carregar()
    return () => {
      ativo = false
      clearTimeout(proxima)
      clearTimeout(limite)
      controller?.abort()
    }
  }, [caminho, intervalo, tentativa])

  const atual = caminho && estado.caminho === caminho && estado.tentativa === tentativa
    ? estado : { dados: null, erro: '', carregando: Boolean(caminho) }
  return { ...atual, atualizar: () => setTentativa((valor) => valor + 1) }
}
