// Demonstração: interpola os pontos cadastrados na ordem da rota, sem serviços externos.
const { parseArgs } = require('node:util');
const { setTimeout: esperar } = require('node:timers/promises');
const { coordenadasValidas, distanciaKm, idValido, GPS_VALIDADE_SEGUNDOS } = require('../src/utils/monitoramento');

const RADIANOS_POR_GRAU = Math.PI / 180;
const AVANCO_FINAL_KM = 0.1;

function normalizarLongitude(longitude) {
  return Math.abs(longitude) <= 180 ? longitude : (longitude + 540) % 360 - 180;
}

function criarProjecaoFinal(pontos) {
  const ultimo = pontos.at(-1);
  const anterior = pontos.findLast(ponto => distanciaKm(ponto, ultimo) > 0);
  const latitude = ultimo.latitude * RADIANOS_POR_GRAU;
  const latitudeAnterior = anterior.latitude * RADIANOS_POR_GRAU;
  const deltaLongitude = (anterior.longitude - ultimo.longitude) * RADIANOS_POR_GRAU;
  // Soma meia volta ao rumo do terminal para o ponto anterior.
  const rumo = Math.atan2(
    Math.sin(deltaLongitude) * Math.cos(latitudeAnterior),
    Math.cos(latitude) * Math.sin(latitudeAnterior)
      - Math.sin(latitude) * Math.cos(latitudeAnterior) * Math.cos(deltaLongitude),
  ) + Math.PI;
  return (distancia) => {
    const distanciaAngular = distancia / 6371;
    const senoLatitudeFinal = Math.sin(latitude) * Math.cos(distanciaAngular)
      + Math.cos(latitude) * Math.sin(distanciaAngular) * Math.cos(rumo);
    const latitudeFinal = Math.asin(Math.max(-1, Math.min(1, senoLatitudeFinal)));
    const avancoLongitude = Math.atan2(
      Math.sin(rumo) * Math.sin(distanciaAngular) * Math.cos(latitude),
      Math.cos(distanciaAngular) - Math.sin(latitude) * Math.sin(latitudeFinal),
    );
    return {
      latitude: latitudeFinal / RADIANOS_POR_GRAU,
      longitude: normalizarLongitude(ultimo.longitude + avancoLongitude / RADIANOS_POR_GRAU),
    };
  };
}

function* criarTrajeto(pontos, velocidade, intervalo, passarUltimoPonto = false, continuar = false) {
  if (pontos.length < 2 || pontos.some((ponto) => !coordenadasValidas(ponto))) {
    throw new Error('A simulação exige pelo menos dois pontos com coordenadas válidas, na ordem da rota.');
  }
  if (!Number.isFinite(velocidade) || velocidade < 1 || velocidade > 180
    || !Number.isInteger(intervalo) || intervalo < 500 || intervalo > 15000) {
    throw new Error('Use velocidade de 1 a 180 km/h e intervalo de 500 a 15000 ms.');
  }
  if (pontos.every((ponto) => distanciaKm(pontos[0], ponto) === 0)) {
    throw new Error('A simulação exige pontos em posições diferentes.');
  }
  const projetar = passarUltimoPonto || continuar ? criarProjecaoFinal(pontos) : null;
  const trajeto = passarUltimoPonto && !continuar ? [...pontos, projetar(AVANCO_FINAL_KM)] : pontos;
  const kmPorEnvio = velocidade * intervalo / 3600000;
  yield { latitude: trajeto[0].latitude, longitude: trajeto[0].longitude, velocidade };
  for (let i = 1; i < trajeto.length; i += 1) {
    const inicio = trajeto[i - 1];
    const fim = trajeto[i];
    const distancia = distanciaKm(inicio, fim);
    if (distancia === 0) continue;
    const passos = Math.max(1, Math.ceil(distancia / kmPorEnvio));
    const velocidadeTrecho = Number((distancia / passos / (intervalo / 3600000)).toFixed(2));
    const deltaLongitude = normalizarLongitude(fim.longitude - inicio.longitude);
    for (let passo = 1; passo <= passos; passo += 1) {
      const fracao = passo / passos;
      const longitude = passo === passos ? fim.longitude : normalizarLongitude(inicio.longitude + deltaLongitude * fracao);
      yield {
        latitude: Number((inicio.latitude + (fim.latitude - inicio.latitude) * fracao).toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
        velocidade: !continuar && i === trajeto.length - 1 && passo === passos ? 0 : velocidadeTrecho,
      };
    }
  }
  if (continuar) {
    for (let envio = 1; ; envio += 1) {
      const { latitude, longitude } = projetar(envio * kmPorEnvio);
      yield { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)), velocidade };
    }
  }
}

async function requisitar(base, caminho, { token, body, signal } = {}) {
  let resposta;
  try {
    resposta = await fetch(`${base}${caminho}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    });
  } catch (erro) {
    if (signal?.aborted) throw erro;
    throw new Error('Não foi possível conectar à API. Confira GPS_API_URL e se o backend está ativo.');
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(dados?.message || `A API respondeu com erro ${resposta.status}.`);
  return dados;
}

async function main() {
  require('dotenv').config({ quiet: true });
  const { values } = parseArgs({ options: {
    rota: { type: 'string' }, intervalo: { type: 'string', default: '2000' },
    velocidade: { type: 'string', default: '60' }, envios: { type: 'string' },
    'passar-ultimo-ponto': { type: 'boolean' },
    continuar: { type: 'boolean' },
    'listar-rotas': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log('Uso: npm run simular-gps -- --rota 1 [--intervalo 2000] [--velocidade 60] [--envios 10]');
    console.log('Use --passar-ultimo-ponto para continuar 100 metros além da última parada.');
    console.log('Use --continuar para seguir no rumo do último trecho até interromper a simulação.');
    console.log('Para consultar o ID e a viagem de hoje: npm run simular-gps -- --listar-rotas');
    console.log('Autenticação: GPS_TOKEN ou GPS_EMAIL + GPS_SENHA. GPS_API_URL usa a porta do backend por padrão.');
    console.log('Interrompa com Ctrl+C. O GPS ficará indisponível após 30 segundos sem novos envios.');
    return;
  }
  const rotaId = values.rota ?? process.env.GPS_ROTA_ID;
  if (!values['listar-rotas'] && !idValido(rotaId)) {
    throw new Error('Informe --rota ID ou use --listar-rotas para consultar as rotas.');
  }
  const intervalo = Number(values.intervalo);
  const velocidade = Number(values.velocidade);
  const limite = values.envios === undefined ? Infinity : Number(values.envios);
  if (limite !== Infinity && (!Number.isInteger(limite) || limite < 1)) {
    throw new Error('--envios deve ser um inteiro positivo.');
  }
  const base = (process.env.GPS_API_URL || `http://localhost:${process.env.PORT || 3333}/api`).replace(/\/+$/, '');
  if (!['http:', 'https:'].includes(new URL(base).protocol)) throw new Error('GPS_API_URL deve usar HTTP ou HTTPS.');
  const controller = new AbortController();
  const interromper = () => controller.abort();
  process.on('SIGINT', interromper);
  process.on('SIGTERM', interromper);
  try {
    let token = process.env.GPS_TOKEN;
    if (!token) {
      if (!process.env.GPS_EMAIL || !process.env.GPS_SENHA) {
        throw new Error('Defina GPS_TOKEN ou GPS_EMAIL e GPS_SENHA de um organizador. Veja o README.');
      }
      const login = await requisitar(base, '/auth/login', {
        body: { email: process.env.GPS_EMAIL, senha: process.env.GPS_SENHA }, signal: controller.signal,
      });
      if (login.usuario.perfil !== 'organizador') throw new Error('O simulador exige uma conta de organizador.');
      token = login.token;
    }
    if (values['listar-rotas']) {
      const { rotas } = await requisitar(base, '/viagens/hoje', { token, signal: controller.signal });
      if (!rotas.length) console.log('Nenhuma rota ativa para este organizador.');
      else {
        console.log('ID da rota\tViagem de hoje\tNome');
        for (const rota of rotas) {
          console.log(`${rota.rotaId}\t${rota.status ?? 'não iniciada'}\t${rota.rotaNome}`);
        }
      }
      return;
    }
    const dashboard = await requisitar(base, `/dashboard?rotaId=${rotaId}`, { token, signal: controller.signal });
    if (dashboard.viagem?.status !== 'em_andamento') {
      throw new Error('Esta rota precisa ter uma viagem de hoje em andamento.');
    }
    console.log(`Simulando a rota "${dashboard.rota.nome}" — viagem #${dashboard.viagem.id}. Ctrl+C interrompe.`);
    let enviados = 0;
    const trajeto = criarTrajeto(dashboard.pontos, velocidade, intervalo, values['passar-ultimo-ponto'], values.continuar);
    for (const posicao of trajeto) {
      if (enviados > 0) await esperar(intervalo, undefined, { signal: controller.signal });
      await requisitar(base, `/viagens/${dashboard.viagem.id}/localizacao`, { token, body: posicao, signal: controller.signal });
      enviados += 1;
      console.log(`#${enviados}: ${posicao.latitude.toFixed(6)}, ${posicao.longitude.toFixed(6)} · ${posicao.velocidade} km/h`);
      if (enviados >= limite) break;
    }
  } catch (erro) {
    if (!controller.signal.aborted) throw erro;
    console.log('Simulação interrompida.');
  } finally {
    process.off('SIGINT', interromper);
    process.off('SIGTERM', interromper);
  }
  console.log(`Envios encerrados. Após ${GPS_VALIDADE_SEGUNDOS}s sem sinal, o mapa indicará localização indisponível.`);
}

if (require.main === module) {
  main().catch((erro) => {
    console.error(erro.message);
    process.exitCode = 1;
  });
}

module.exports = { criarTrajeto };
