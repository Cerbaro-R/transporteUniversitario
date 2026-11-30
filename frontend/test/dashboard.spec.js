import { test, expect } from '@playwright/test'

// O navegador exercita React/Leaflet reais. Somente HTTP e tiles são controlados
// nestes testes; a API, o banco e o simulador têm testes de integração próprios.
const usuario = { id: 2, nome: 'Aluno Teste', perfil: 'aluno' }
const pontos = [
  { id: 1, nome: 'Praça Central', ordem: 1, latitude: -26.9614, longitude: -52.5352 },
  { id: 2, nome: 'Trevo', ordem: 2, latitude: -26.9681, longitude: -52.5419 },
  { id: 3, nome: 'Sem coordenadas', ordem: 3, latitude: null, longitude: null },
]

function dashboard(estado, rotaId) {
  const agora = new Date()
  const disponivel = !estado.semGps
  return {
    data: '2026-11-28',
    rota: { id: rotaId, nome: `Rota ${rotaId}`, horarioSaida: '18:00:00', horarioRetorno: '22:30:00', prazoCheckin: '17:00:00' },
    viagem: estado.semViagem ? null : { id: rotaId, status: 'em_andamento' },
    pontos: estado.semPontos ? [] : pontos,
    aluno: { status: estado.status || 'confirmado', retorna: estado.retorna ?? true,
      pontoEmbarqueId: estado.pontoCheckin ?? 2, origemPonto: estado.status === 'pendente' ? 'padrao' : 'checkin', prazoEncerrado: false },
    monitoramento: {
      disponivel: disponivel && !estado.semViagem,
      motivo: estado.semViagem ? 'sem_viagem' : estado.semGps ? 'sinal_desatualizado' : null,
      consultadoEm: agora.toISOString(),
      ultimaAtualizacao: agora.toISOString(),
      expiraEm: new Date(agora.getTime() + (estado.expiraEmMs ?? 30000)).toISOString(),
      localizacao: disponivel ? { latitude: estado.moveu ? -26.965 : -26.9614, longitude: -52.5352, velocidade: estado.semVelocidade ? null : 60 } : null,
      previsoes: [
        { pontoEmbarqueId: 1, minutos: 0, distanciaKm: 0 },
        estado.passouTrevo
          ? { pontoEmbarqueId: 2, minutos: null, distanciaKm: null, motivo: 'ponto_percorrido' }
          : { pontoEmbarqueId: 2, minutos: estado.semVelocidade ? null : estado.moveu ? 2 : 4, distanciaKm: 1.2, motivo: estado.semVelocidade ? 'sem_velocidade' : null },
        { pontoEmbarqueId: 3, minutos: null, motivo: 'ponto_sem_coordenadas' },
      ],
    },
  }
}

let errosPagina
test.beforeEach(async ({ page }) => {
  errosPagina = []
  page.on('pageerror', (erro) => errosPagina.push(erro.message))
  await page.addInitScript(() => localStorage.setItem('transporte.token', 'token-apenas-para-teste'))
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=', 'base64'),
  }))
})
test.afterEach(() => expect(errosPagina).toEqual([]))

async function preparar(page, estado = {}) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    let json
    if (url.pathname === '/api/auth/eu') json = { usuario: { ...usuario, perfil: estado.perfil || 'aluno' } }
    else if (url.pathname === '/api/dashboard/rotas') {
      json = estado.semRotas ? [] : [{ id: 1, nome: 'Rota Centro' }, { id: 2, nome: 'Rota Norte' }]
    } else if (url.pathname === '/api/dashboard') {
      if (estado.erroApi) return route.fulfill({ status: estado.erroApi, json: { message: 'API indisponível.' } })
      if (estado.falhaRede) return route.abort('failed')
      if (estado.esperar && url.searchParams.get('rotaId') === '1') {
        estado.pendente = true
        await estado.esperar
      }
      json = dashboard(estado, Number(url.searchParams.get('rotaId')))
    } else if (url.pathname === '/api/avisos') {
      if (estado.erroAvisos) return route.fulfill({ status: 503, json: { message: 'Falha nos avisos.' } })
      json = estado.semAvisos ? [] : [{ id: 1, mensagem: estado.aviso || 'Embarque pela entrada principal.', autor: { nome: 'Organizador' }, createdAt: new Date().toISOString(), rotaId: null }]
    } else return route.fulfill({ status: 404, json: { message: 'Endpoint não configurado no teste.' } })
    await route.fulfill({ json }).catch(() => {}) // A troca de rota pode abortar uma requisição pendente.
  })
  await page.goto('/')
  return estado
}

test('reúne mapa, previsão, check-in, retorno e avisos com atribuição OSM', async ({ page }) => {
  await preparar(page)
  await expect(page.getByRole('heading', { name: 'Olá, Aluno!' })).toBeVisible()
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  await expect(page.getByText('Confirmado', { exact: true })).toBeVisible()
  await expect(page.getByText('Retorno no ônibus: Sim')).toBeVisible()
  await expect(page.getByText('Embarque pela entrada principal.')).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
  await expect(page.locator('.marcador-ponto')).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'OpenStreetMap', exact: true })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
})

test('polling move o marcador e atualiza previsão, check-in e avisos', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page)
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  const antes = await page.locator('.marcador-onibus').getAttribute('style')
  Object.assign(estado, { moveu: true, retorna: false, aviso: 'Saída alterada para 18h10.' })
  await page.clock.runFor(5500)
  await expect(page.getByText('Cerca de 2 min')).toBeVisible()
  await expect(page.getByText('Retorno no ônibus: Não')).toBeVisible()
  await expect(page.getByText('Saída alterada para 18h10.')).toBeVisible()
  await expect(page.locator('.marcador-onibus')).not.toHaveAttribute('style', antes)
})

test('remove posição e previsão quando o sinal expira mesmo antes de nova resposta', async ({ page }) => {
  await page.clock.install()
  await preparar(page, { expiraEmMs: 2000 })
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
  await page.clock.runFor(3100)
  await expect(page.getByText(/Localização indisponível no momento/)).toBeVisible()
  await expect(page.getByText('Previsão indisponível', { exact: true })).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(0)
})

test('perda e recuperação do GPS preservam pontos de embarque', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page, { semGps: true })
  await expect(page.getByText(/Localização indisponível no momento/)).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(0)
  await expect(page.locator('.marcador-ponto')).toHaveCount(2)
  estado.semGps = false
  await page.clock.runFor(5500)
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
})

test('exibe ponto já percorrido sem ocultar a previsão dos demais ou o alerta de GPS', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page)
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  estado.passouTrevo = true
  await page.clock.runFor(5500)
  await expect(page.getByText('Ônibus já passou pelo ponto', { exact: true })).toBeVisible()
  await expect(page.getByText('Cerca de 4 min')).toHaveCount(0)
  const seletor = page.getByRole('combobox', { name: 'Ponto para previsão' })
  await seletor.click()
  await page.getByRole('option', { name: 'Praça Central' }).click()
  await expect(page.getByText('Próximo ao ponto', { exact: true })).toBeVisible()
  await seletor.click()
  await page.getByRole('option', { name: 'Trevo' }).click()
  estado.semGps = true
  await page.clock.runFor(5500)
  await expect(page.getByText(/Localização indisponível no momento/)).toBeVisible()
  await expect(page.getByText('Ônibus já passou pelo ponto', { exact: true })).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(0)
})

test('não prevê chegada sem velocidade ou coordenadas do ponto', async ({ page }) => {
  await preparar(page, { semVelocidade: true })
  await expect(page.getByText('Ônibus parado ou velocidade não informada.')).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Ponto para previsão' }).click()
  await page.getByRole('option', { name: 'Sem coordenadas', exact: true }).click()
  await expect(page.getByText('Este ponto não possui coordenadas válidas.')).toBeVisible()
})

test('mostra status pendente e não utilizará sem confirmação inventada', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page, { status: 'pendente' })
  await expect(page.getByText('Pendente', { exact: true })).toBeVisible()
  await expect(page.getByText('Nenhuma confirmação registrada para esta viagem.')).toBeVisible()
  estado.status = 'nao_utilizara'
  await page.clock.runFor(5500)
  await expect(page.getByText('Não utilizará', { exact: true })).toBeVisible()
  await expect(page.getByText(/Retorno no ônibus:/)).toHaveCount(0)
})

test('trata ausência de viagem, pontos, avisos e vínculo com rota', async ({ page }) => {
  const estado = await preparar(page, { semViagem: true, semPontos: true, semAvisos: true })
  await expect(page.getByText('Sem viagem hoje', { exact: true })).toBeVisible()
  await expect(page.getByText('Nenhuma coordenada disponível para exibir no mapa.')).toBeVisible()
  await expect(page.getByText('Nenhum aviso publicado.')).toBeVisible()
  estado.semRotas = true
  await page.reload()
  await expect(page.getByText(/Você ainda não está vinculado a uma rota ativa/)).toBeVisible()
  await expect(page.locator('.mapa-onibus')).toHaveCount(0)
})

test('falha de rede ou da API oculta dados antigos e permite tentar novamente', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page)
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
  estado.falhaRede = true
  await page.clock.runFor(5500)
  await expect(page.getByText(/Não foi possível atualizar o dashboard/)).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(0)
  estado.falhaRede = false
  estado.erroApi = 503
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText(/API indisponível/)).toBeVisible()
  estado.erroApi = null
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
})

test('erro nos avisos não impede acompanhar o ônibus', async ({ page }) => {
  await preparar(page, { erroAvisos: true })
  await expect(page.getByText(/Não foi possível atualizar os avisos/)).toBeVisible()
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
})

test('falha no mapa de fundo informa o problema sem inventar falha de GPS', async ({ page }) => {
  await page.unroute('https://tile.openstreetmap.org/**')
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort('failed'))
  await preparar(page)
  await expect(page.getByText(/Não foi possível carregar o mapa de fundo/)).toBeVisible()
  await expect(page.getByText('GPS ativo', { exact: true })).toBeVisible()
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
})

test('resposta atrasada da rota anterior não substitui a rota selecionada', async ({ page }) => {
  await page.clock.install()
  const estado = await preparar(page)
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  let liberar
  estado.esperar = new Promise((resolve) => { liberar = resolve })
  await page.clock.runFor(5500)
  await expect.poll(() => estado.pendente).toBe(true)
  await page.getByRole('combobox', { name: 'Rota', exact: true }).click()
  await page.getByRole('option', { name: 'Rota Norte' }).click()
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  liberar()
  await expect(page.getByRole('combobox', { name: 'Rota', exact: true })).toContainText('Rota Norte')
  await expect(page.locator('.marcador-onibus')).toHaveCount(1)
})

test('funciona em celular sem rolagem horizontal e permite abrir o menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await preparar(page)
  await expect(page.getByText('Cerca de 4 min')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mapa do ônibus e pontos de embarque' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => {
    const mapa = await page.locator('.mapa-onibus').boundingBox()
    const marcador = await page.locator('.marcador-onibus').boundingBox()
    return marcador.x >= mapa.x && marcador.x + marcador.width <= mapa.x + mapa.width
      && marcador.y >= mapa.y && marcador.y + marcador.height <= mapa.y + mapa.height
  }).toBe(true)
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible()
})

test('organizador vê a viagem e aluno continua impedido de acessar o painel restrito', async ({ page }) => {
  const estado = await preparar(page, { perfil: 'organizador' })
  await expect(page.getByRole('heading', { name: 'Viagem de hoje' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Seu check-in' })).toHaveCount(0)
  estado.perfil = 'aluno'
  await page.goto('/passageiros')
  await expect(page.getByText(/Permissão insuficiente/)).toBeVisible()
})

test('sessão expirada redireciona ao login', async ({ page }) => {
  await preparar(page, { erroApi: 401 })
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible()
})
