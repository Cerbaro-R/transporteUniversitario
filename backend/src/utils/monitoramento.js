// Regras da Pessoa D. Coordenadas em graus, velocidade em km/h e tempo em segundos.
const GPS_VALIDADE_SEGUNDOS = 30;
const MENSAGEM_INDISPONIVEL = 'Localização indisponível no momento';
const FUSO = 'America/Sao_Paulo';
const RAIO_PONTO_METROS = 50;
const MARGEM_PASSAGEM_METROS = 15;

function hoje(agora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(agora);
}

function horarioAtual(agora = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(agora);
}

function idValido(valor) {
  return /^\d+$/.test(String(valor)) && Number.isSafeInteger(Number(valor))
    && Number(valor) > 0 && Number(valor) <= 2147483647;
}

function coordenadasValidas(ponto) {
  return Number.isFinite(ponto?.latitude) && Math.abs(ponto.latitude) <= 90
    && Number.isFinite(ponto?.longitude) && Math.abs(ponto.longitude) <= 180;
}

function validarLocalizacao(body) {
  const erros = {};
  if (!Number.isFinite(body?.latitude) || Math.abs(body.latitude) > 90) {
    erros.latitude = 'Informe latitude numérica entre -90 e 90.';
  }
  if (!Number.isFinite(body?.longitude) || Math.abs(body.longitude) > 180) {
    erros.longitude = 'Informe longitude numérica entre -180 e 180.';
  }
  if (body?.velocidade != null && (!Number.isFinite(body.velocidade)
    || body.velocidade < 0 || body.velocidade > 180)) {
    erros.velocidade = 'Informe velocidade numérica entre 0 e 180 km/h.';
  }
  return erros;
}

function podeAcessarRota(rota, usuario) {
  return (usuario.perfil === 'organizador' && rota.organizadorId === usuario.id)
    || (usuario.perfil === 'aluno' && rota.alunoVinculado);
}

// Haversine: distância sobre a superfície da Terra, sem consultar serviços de rotas.
function distanciaKm(origem, destino) {
  const rad = (graus) => graus * Math.PI / 180;
  const a = Math.sin(rad(destino.latitude - origem.latitude) / 2) ** 2
    + Math.cos(rad(origem.latitude)) * Math.cos(rad(destino.latitude))
    * Math.sin(rad(destino.longitude - origem.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

// Projeção local em metros, suficiente para cruzamentos nas imediações de um ponto.
function deslocamento(origem, destino) {
  const metrosPorGrau = Math.PI * 6371000 / 180;
  return [
    (destino.longitude - origem.longitude) * metrosPorGrau * Math.cos(origem.latitude * Math.PI / 180),
    (destino.latitude - origem.latitude) * metrosPorGrau,
  ];
}

function direcao(vetor) {
  const comprimento = Math.hypot(...vetor);
  return comprimento ? vetor.map((valor) => valor / comprimento) : null;
}

function produto([x, y], [u, v]) {
  return x * u + y * v;
}

function pontosPercorridos(pontos, historico, agora) {
  const ordenados = pontos.filter(coordenadasValidas).sort((a, b) => a.ordem - b.ordem);
  const direcoes = ordenados.map((ponto, i) => [
    i > 0 && direcao(deslocamento(ponto, ordenados[i - 1]).map((valor) => -valor)),
    i + 1 < ordenados.length && direcao(deslocamento(ponto, ordenados[i + 1])),
  ].filter(Boolean));
  const percorridos = new Set();
  const cruzamentosPorPonto = ordenados.map(() => new Map());
  let primeiroPendente = 0;

  for (let i = 1; i < historico.length && primeiroPendente < ordenados.length; i += 1) {
    const anterior = historico[i - 1];
    const atual = historico[i];
    const instante = new Date(atual.registradoEm).getTime();
    const segundos = (instante - new Date(anterior.registradoEm).getTime()) / 1000;
    // Um intervalo sem sinal ou um salto implausível não descreve o caminho do ônibus.
    if (!coordenadasValidas(anterior) || !coordenadasValidas(atual) || instante > agora.getTime()
      || !(segundos >= 0 && segundos < GPS_VALIDADE_SEGUNDOS)
      || distanciaKm(anterior, atual) * 1000 > 50 * segundos + RAIO_PONTO_METROS) {
      for (const cruzamentos of cruzamentosPorPonto) cruzamentos.clear();
      continue;
    }

    let fracaoMinima = 0;
    // Se o GPS perdeu uma passagem, ainda é possível confirmar um ponto posterior.
    for (let indice = primeiroPendente; indice < ordenados.length; indice += 1) {
      const ponto = ordenados[indice];
      const cruzamentos = cruzamentosPorPonto[indice];
      const antes = deslocamento(ponto, anterior);
      const depois = deslocamento(ponto, atual);
      const movimento = depois.map((valor, eixo) => valor - antes[eixo]);
      const comprimento = Math.hypot(...movimento);
      if (!comprimento) continue;
      // Sem vizinhos com coordenadas, só o movimento observado fornece um eixo.
      const eixos = direcoes[indice].length ? direcoes[indice] : [cruzamentos.get(0) ?? direcao(movimento)];
      let fracaoConfirmada = null;

      for (const [eixo, sentido] of eixos.entries()) {
        const inicio = produto(antes, sentido);
        const fim = produto(depois, sentido);
        const avanco = fim - inicio;
        if (fim < 0) cruzamentos.delete(eixo);

        let fracao = fracaoMinima;
        if (inicio <= 0 && fim > 0 && avanco >= comprimento / 2) {
          const cruzouEm = -inicio / avanco;
          const intersecao = antes.map((valor, k) => valor + movimento[k] * cruzouEm);
          if (cruzouEm >= fracaoMinima && Math.hypot(...intersecao) <= RAIO_PONTO_METROS) {
            cruzamentos.set(eixo, sentido);
            fracao = cruzouEm;
          }
        }
        if (cruzamentos.has(eixo) && avanco > 0 && fim >= MARGEM_PASSAGEM_METROS) {
          fracaoConfirmada = Math.min(fracaoConfirmada ?? fracao, fracao);
        }
      }
      if (fracaoConfirmada === null) continue;
      percorridos.add(ponto.id);
      primeiroPendente = indice + 1;
      fracaoMinima = fracaoConfirmada;
    }
  }
  return percorridos;
}

function preverChegada(localizacao, ponto) {
  const base = { pontoEmbarqueId: ponto.id, minutos: null, distanciaKm: null };
  if (!coordenadasValidas(ponto)) return { ...base, motivo: 'ponto_sem_coordenadas' };
  const distancia = distanciaKm(localizacao, ponto);
  base.distanciaKm = Math.round(distancia * 1000) / 1000;
  if (distancia * 1000 <= RAIO_PONTO_METROS) return { ...base, minutos: 0, motivo: 'proximo_ao_ponto' };
  if (!Number.isFinite(localizacao.velocidade) || localizacao.velocidade <= 0
    || localizacao.velocidade > 180) {
    return { ...base, motivo: 'sem_velocidade' };
  }
  return { ...base, minutos: Math.ceil(distancia / localizacao.velocidade * 60), motivo: null };
}

function montarMonitoramento(viagem, localizacao, pontos = [], agora = new Date(), historico = []) {
  const instante = localizacao ? new Date(localizacao.registradoEm).getTime() : NaN;
  const idade = (agora.getTime() - instante) / 1000;
  let motivo = null;
  if (!viagem) motivo = 'sem_viagem';
  else if (viagem.data !== hoje(agora)) motivo = 'fora_do_dia';
  else if (viagem.status !== 'em_andamento') motivo = 'viagem_inativa';
  else if (!localizacao) motivo = 'sem_sinal';
  else if (!coordenadasValidas(localizacao) || !Number.isFinite(idade) || idade < 0) motivo = 'dados_invalidos';
  else if (idade >= GPS_VALIDADE_SEGUNDOS) motivo = 'sinal_desatualizado';

  const viagemAtiva = viagem?.status === 'em_andamento' && viagem.data === hoje(agora);
  const percorridos = viagemAtiva ? pontosPercorridos(pontos, historico, agora) : new Set();
  const previsoes = [];
  for (const ponto of pontos) {
    if (percorridos.has(ponto.id)) {
      previsoes.push({ pontoEmbarqueId: ponto.id, minutos: null, distanciaKm: null, motivo: 'ponto_percorrido' });
    } else if (!motivo) {
      previsoes.push(preverChegada(localizacao, ponto));
    }
  }

  return {
    disponivel: motivo === null,
    motivo,
    message: motivo ? MENSAGEM_INDISPONIVEL : null,
    consultadoEm: agora.toISOString(),
    ultimaAtualizacao: Number.isFinite(instante) ? new Date(instante).toISOString() : null,
    expiraEm: Number.isFinite(instante)
      ? new Date(instante + GPS_VALIDADE_SEGUNDOS * 1000).toISOString() : null,
    validadeSegundos: GPS_VALIDADE_SEGUNDOS,
    // Nunca devolve uma posição antiga como se fosse a posição atual.
    localizacao: motivo ? null : localizacao,
    previsoes,
  };
}

module.exports = {
  GPS_VALIDADE_SEGUNDOS, MENSAGEM_INDISPONIVEL, hoje, horarioAtual, idValido,
  coordenadasValidas, validarLocalizacao, podeAcessarRota, distanciaKm,
  preverChegada, montarMonitoramento,
};
