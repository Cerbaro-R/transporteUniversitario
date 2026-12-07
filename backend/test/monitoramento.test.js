const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hoje, horarioAtual, idValido, validarLocalizacao, distanciaKm, preverChegada, montarMonitoramento,
} = require('../src/utils/monitoramento');
const { criarTrajeto } = require('../scripts/simularGps');

const agora = new Date('2026-11-28T18:00:00Z');
const viagem = { id: 1, data: '2026-11-28', status: 'em_andamento' };
const posicao = { latitude: 0, longitude: 0, velocidade: 60, registradoEm: agora.toISOString() };

test('usa o dia e o horário de São Paulo, inclusive na virada da data UTC', () => {
  const virada = new Date('2026-11-29T01:30:00Z');
  assert.equal(hoje(virada), '2026-11-28');
  assert.equal(horarioAtual(virada), '22:30:00');
});

test('valida identificadores sem coerções ambíguas ou overflow do INTEGER', () => {
  for (const id of [undefined, null, '', '1.1', '-1', '1e2', '1 OR 1=1', '2147483648', ['1', '2']]) {
    assert.equal(idValido(id), false, String(id));
  }
  assert.equal(idValido('12'), true);
});

test('aceita coordenadas zero e limites geográficos; velocidade é opcional', () => {
  for (const ponto of [{ latitude: 0, longitude: 0 }, { latitude: -90, longitude: 180, velocidade: 0 }]) {
    assert.deepEqual(validarLocalizacao(ponto), {});
  }
});

test('rejeita números em texto, nulos, booleanos, não finitos e fora dos limites', () => {
  for (const valor of [null, undefined, '', '12', false, NaN, Infinity, -91, 91]) {
    assert.ok(validarLocalizacao({ latitude: valor, longitude: 0 }).latitude);
  }
  assert.ok(validarLocalizacao({ latitude: 0, longitude: -181 }).longitude);
  for (const valor of ['60', true, -1, 181, Infinity]) {
    assert.ok(validarLocalizacao({ latitude: 0, longitude: 0, velocidade: valor }).velocidade);
  }
  assert.ok(validarLocalizacao(null).latitude);
});

test('Haversine e previsão têm resultado conhecido no equador', () => {
  const ponto = { id: 2, latitude: 0, longitude: 1 };
  assert.ok(Math.abs(distanciaKm(posicao, ponto) - 111.195) < 0.001);
  assert.equal(preverChegada(posicao, ponto).minutos, 112);
  assert.equal(preverChegada({ ...posicao, velocidade: 120 }, ponto).minutos, 56);
});

test('não inventa velocidade ou coordenadas para calcular a chegada', () => {
  const ponto = { id: 2, latitude: 0, longitude: 1 };
  for (const velocidade of [null, 0, undefined, -1, NaN, 181]) {
    assert.equal(preverChegada({ ...posicao, velocidade }, ponto).minutos, null);
  }
  assert.equal(preverChegada(posicao, { ...ponto, latitude: null }).motivo, 'ponto_sem_coordenadas');
  assert.equal(preverChegada({ ...posicao, velocidade: 0 }, { ...ponto, longitude: 0 }).minutos, 0);
});

test('sinal expira exatamente aos 30 segundos; histórico não vira posição atual', () => {
  const recente = montarMonitoramento(viagem, posicao, [], new Date(agora.getTime() + 29999));
  assert.equal(recente.disponivel, true);
  const vencido = montarMonitoramento(viagem, posicao, [], new Date(agora.getTime() + 30000));
  assert.equal(vencido.disponivel, false);
  assert.equal(vencido.localizacao, null);
  assert.deepEqual(vencido.previsoes, []);
  assert.equal(vencido.message, 'Localização indisponível no momento');
  assert.equal(vencido.ultimaAtualizacao, posicao.registradoEm);
});

test('não mostra GPS em viagem ausente, antiga, inativa ou com timestamp inválido', () => {
  assert.equal(montarMonitoramento(null, posicao, [], agora).motivo, 'sem_viagem');
  assert.equal(montarMonitoramento(viagem, null, [], agora).motivo, 'sem_sinal');
  assert.equal(montarMonitoramento({ ...viagem, data: '2026-11-27' }, posicao, [], agora).motivo, 'fora_do_dia');
  for (const status of ['agendada', 'cancelada', 'concluida']) {
    assert.equal(montarMonitoramento({ ...viagem, status }, posicao, [], agora).disponivel, false);
  }
  for (const registradoEm of ['inválido', '2026-11-28T18:00:01Z']) {
    assert.equal(montarMonitoramento(viagem, { ...posicao, registradoEm }, [], agora).motivo, 'dados_invalidos');
  }
});

test('simulador avança em ordem, termina no ponto e reduz a distância ao destino', () => {
  const pontos = [{ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0.001 }];
  const percurso = [...criarTrajeto(pontos, 60, 2000)];
  assert.ok(percurso.length > 2);
  assert.equal(percurso[0].longitude, 0);
  assert.equal(percurso.at(-1).longitude, 0.001);
  assert.equal(percurso.at(-1).velocidade, 0);
  for (let i = 1; i < percurso.length; i += 1) {
    assert.ok(percurso[i].longitude > percurso[i - 1].longitude);
    assert.deepEqual(validarLocalizacao(percurso[i]), {});
    assert.ok(distanciaKm(percurso[i - 1], percurso[i]) <= 60 * 2000 / 3600000 + 0.0002);
  }
});

test('simulador rejeita rotas sem geometria e parâmetros inválidos', () => {
  const ponto = { latitude: 0, longitude: 0 };
  for (const pontos of [[], [ponto], [ponto, ponto], [ponto, { latitude: null, longitude: 1 }]]) {
    assert.throws(() => [...criarTrajeto(pontos, 60, 2000)]);
  }
  assert.throws(() => [...criarTrajeto([ponto, { latitude: 0, longitude: 1 }], 200, 2000)]);
  assert.throws(() => [...criarTrajeto([ponto, { latitude: 0, longitude: 1 }], 60, 30000)]);
});

const pontosDemonstracao = [
  { id: 1, ordem: 1, latitude: -26.9614, longitude: -52.5352 },
  { id: 2, ordem: 2, latitude: -26.9614, longitude: -52.537 },
  { id: 3, ordem: 3, latitude: -26.9614, longitude: -52.54802 },
];

test('simulador confirma a passagem pelo terminal ao seguir mais 100 metros', () => {
  const pontos = pontosDemonstracao;
  const trajeto = [...criarTrajeto(pontos, 60, 2000, true)];
  const historico = trajeto.map((posicao, i) => ({
    ...posicao, registradoEm: new Date(agora.getTime() + i * 2000),
  }));
  const noTerminal = historico[39];
  assert.equal(noTerminal.longitude, pontos[2].longitude);
  const chegada = montarMonitoramento(viagem, noTerminal, pontos, noTerminal.registradoEm, historico.slice(0, 40));
  assert.equal(chegada.previsoes[2].motivo, 'proximo_ao_ponto');
  const depoisDoTerminal = historico[40];
  const passagem = montarMonitoramento(viagem, depoisDoTerminal, pontos, depoisDoTerminal.registradoEm, historico.slice(0, 41));
  assert.equal(passagem.previsoes[2].motivo, 'ponto_percorrido');
  assert.ok(Math.abs(distanciaKm(pontos[2], trajeto.at(-1)) - 0.1) < 0.0002);
  assert.equal(trajeto.at(-1).velocidade, 0);
});

test('modo contínuo mantém o rumo e a velocidade depois do último ponto', () => {
  const pontos = pontosDemonstracao;
  const terminal = pontos.at(-1);
  const normal = [...criarTrajeto(pontos, 60, 2000)];
  const continuo = criarTrajeto(pontos, 60, 2000, false, true);
  const posicoes = Array.from({ length: normal.length + 60 }, () => continuo.next().value);
  assert.equal(posicoes[normal.length - 1].longitude, terminal.longitude);
  assert.ok(posicoes[normal.length - 1].velocidade > 0);
  const depoisDoTerminal = posicoes.slice(normal.length);
  assert.ok(depoisDoTerminal.every((posicao, i) => {
    const anterior = depoisDoTerminal[i - 1] ?? terminal;
    return posicao.longitude < anterior.longitude && posicao.velocidade === 60;
  }));
  assert.ok(Math.abs(distanciaKm(terminal, posicoes.at(-1)) - 2) < 0.001);
});

const paradas = [
  { id: 1, ordem: 1, latitude: 0, longitude: 0 },
  { id: 2, ordem: 2, latitude: 0, longitude: 0.001 },
  { id: 3, ordem: 3, latitude: 0, longitude: 0.003 },
];

function previsoesDoPercurso(posicoes, pontos = paradas) {
  const historico = posicoes.map(([longitude, latitude = 0, segundos = 0], i) => ({
    ...posicao, longitude, latitude, registradoEm: new Date(agora.getTime() + (i * 5 + segundos) * 1000),
  }));
  const ultima = historico.at(-1);
  return montarMonitoramento(viagem, ultima, pontos, ultima.registradoEm, historico).previsoes;
}

test('só confirma depois de cruzar e avançar além da margem do ponto', () => {
  const aproximando = [[0], [0.00035]];
  assert.ok(previsoesDoPercurso(aproximando)[1].minutos > 0);
  const noPonto = [...aproximando, [0.001]];
  assert.equal(previsoesDoPercurso(noPonto)[1].motivo, 'proximo_ao_ponto');
  const margem = [...noPonto, [0.00106]];
  assert.equal(previsoesDoPercurso(margem)[1].motivo, 'proximo_ao_ponto');
  const afastando = [...margem, [0.00121], [0.0021]];
  assert.equal(previsoesDoPercurso(afastando)[1].motivo, 'ponto_percorrido');
  const voltou = [...afastando, [0.001], [0.0004]];
  assert.equal(previsoesDoPercurso(voltou)[1].motivo, 'ponto_percorrido');
  assert.ok(previsoesDoPercurso(afastando)[2].minutos > 0);
});

test('detecta cruzamento sem leitura exata e rejeita sentido inverso, desvio e salto sem sinal', () => {
  assert.equal(previsoesDoPercurso([[0.0006], [0.0014]])[1].motivo, 'ponto_percorrido');
  for (const percurso of [
    [[0.0014], [0.0006]],
    [[0.0006, 0.0006], [0.0014, 0.0006]],
    [[0.0006], [0.0014, 0, 30]],
    [[-0.02], [0.02]],
    [[0.00097], [0.00104], [0.00096]],
  ]) {
    assert.notEqual(previsoesDoPercurso(percurso)[1].motivo, 'ponto_percorrido');
  }
});

test('reconhece uma curva da rota e continua detectando pontos após uma passagem sem evidência', () => {
  const curva = [paradas[0], paradas[1], { ...paradas[2], latitude: 0.003, longitude: 0.001 }];
  const previsoes = previsoesDoPercurso([[0.0006], [0.001], [0.001, 0.0003]], curva);
  assert.notEqual(previsoes[0].motivo, 'ponto_percorrido');
  assert.equal(previsoes[1].motivo, 'ponto_percorrido');
  assert.ok(previsoes[2].minutos > 0);
});

test('usa a aproximação e a saída observadas quando a rota tem um único ponto com coordenadas', () => {
  const [previsao] = previsoesDoPercurso([[0.0006], [0.00107], [0.0013]], [paradas[1]]);
  assert.equal(previsao.motivo, 'ponto_percorrido');
});
