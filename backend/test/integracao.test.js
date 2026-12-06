const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { Client } = require('pg');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Configure TEST_DATABASE_URL para um PostgreSQL de testes. Um schema isolado será criado e removido.');
}

test('API real com PostgreSQL, JWT, dashboard e simulador', async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  process.env.DB_HOST = url.hostname;
  process.env.DB_PORT = url.port || '5432';
  process.env.DB_NAME = decodeURIComponent(url.pathname.slice(1));
  process.env.DB_USER = decodeURIComponent(url.username);
  process.env.DB_PASSWORD = decodeURIComponent(url.password);
  process.env.JWT_SECRET = randomUUID();
  const senha = randomUUID();
  const schema = `pessoa_d_test_${randomUUID().replaceAll('-', '')}`;
  const cliente = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await cliente.connect();
  await cliente.query(`CREATE SCHEMA "${schema}"`);
  await cliente.query(`SET search_path TO "${schema}"`);
  const { sequelize, Usuario } = require('../src/models');
  sequelize.addHook('afterConnect', (conexao) => conexao.query(`SET search_path TO "${schema}"`));
  let servidor;
  t.after(async () => {
    if (servidor) {
      servidor.closeAllConnections();
      await new Promise((done) => servidor.close(done));
    }
    await sequelize.close();
    assert.match(schema, /^pessoa_d_test_[a-f0-9]+$/);
    await cliente.query(`DROP SCHEMA "${schema}" CASCADE`);
    await cliente.end();
  });
  await cliente.query(await readFile(resolve(__dirname, '../database/schema.sql'), 'utf8'));
  const hash = await Usuario.gerarHash(senha);
  await cliente.query(`INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES
    ('Organizador', 'org@teste.local', $1, 'organizador'),
    ('Aluno Confirmado', 'aluno@teste.local', $1, 'aluno'),
    ('Outro Organizador', 'outro@teste.local', $1, 'organizador'),
    ('Aluno Externo', 'externo@teste.local', $1, 'aluno'),
    ('Aluno Pendente', 'pendente@teste.local', $1, 'aluno'),
    ('Aluno Ausente', 'ausente@teste.local', $1, 'aluno')`, [hash]);
  await cliente.query(`INSERT INTO rotas (nome, organizador_id, horario_saida, prazo_checkin, ativa) VALUES
    ('Rota A', 1, '18:00', '17:00', TRUE), ('Rota B', 3, '18:00', '17:00', TRUE),
    ('Sem viagem', 1, '18:00', '17:00', TRUE), ('Inativa', 1, '18:00', '17:00', FALSE),
    ('Agendada', 1, '18:00', '17:00', TRUE), ('Concluída', 1, '18:00', '17:00', TRUE),
    ('Cancelada', 1, '18:00', '17:00', TRUE)`);
  await cliente.query(`INSERT INTO pontos_embarque (rota_id, nome, latitude, longitude, ordem) VALUES
    (1, 'Praça', -26.9614, -52.5352, 1), (1, 'Trevo', -26.9681, -52.5419, 2),
    (1, 'Sem coordenadas', NULL, NULL, 3), (2, 'Outro ponto', -27, -53, 1)`);
  const { hoje } = require('../src/utils/monitoramento');
  await cliente.query(`INSERT INTO viagens (rota_id, data, status) VALUES
    (1, $1, 'em_andamento'), (2, $1, 'em_andamento'), (1, $1::date - 1, 'em_andamento'),
    (5, $1, 'agendada'), (6, $1, 'concluida'), (7, $1, 'cancelada'), (4, $1, 'em_andamento')`, [hoje()]);
  await cliente.query(`INSERT INTO rota_passageiros (rota_id, aluno_id, ponto_embarque_padrao_id) VALUES
    (1, 2, 1), (3, 2, NULL), (2, 4, 4), (1, 5, 1), (1, 6, 2)`);
  await cliente.query(`INSERT INTO checkins (viagem_id, aluno_id, ponto_embarque_id, vai, retorna) VALUES
    (1, 2, 2, TRUE, FALSE), (1, 6, NULL, FALSE, FALSE)`);
  await cliente.query(`INSERT INTO avisos (autor_id, rota_id, mensagem) VALUES
    (1, NULL, 'Geral'), (1, 1, 'Aviso A'), (3, 2, 'Aviso B')`);
  const app = require('../src/app');
  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const base = `http://127.0.0.1:${servidor.address().port}/api`;
  const { gerarToken } = require('../src/utils/token');
  const tokens = Object.fromEntries([1, 2, 3, 4, 5, 6].map((id) => [id,
    gerarToken({ id, perfil: [1, 3].includes(id) ? 'organizador' : 'aluno' })]));
  const posicao = { latitude: -26.9614, longitude: -52.5352, velocidade: 60 };
  async function pedir(caminho, { usuario = 2, body, method } = {}) {
    const resposta = await fetch(`${base}${caminho}`, {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      headers: { ...(usuario && { Authorization: `Bearer ${tokens[usuario]}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: resposta.status, dados: await resposta.json(), headers: resposta.headers };
  }
  const enviar = (body = posicao, viagem = 1) => pedir(`/viagens/${viagem}/localizacao`, { usuario: 1, body });

  await t.test('autenticação real, health e rotas existentes continuam funcionando', async () => {
    assert.equal((await pedir('/health', { usuario: null })).status, 200);
    const login = await pedir('/auth/login', { usuario: null, body: { email: 'org@teste.local', senha } });
    assert.equal(login.status, 200);
    assert.ok(login.dados.token);
    assert.equal(login.dados.usuario.senhaHash, undefined);
    assert.equal((await pedir('/auth/login', { usuario: null, body: { email: 'org@teste.local', senha: 'errada' } })).status, 401);
    assert.equal((await pedir('/auth/eu')).dados.usuario.id, 2);
    assert.equal((await pedir('/passageiros?rotaId=1', { usuario: 1 })).dados.resumo.confirmados, 1);
    assert.equal((await pedir('/passageiros?rotaId=1')).status, 403);
  });

  await t.test('exige login, papel organizador e vínculo com a rota', async () => {
    for (const caminho of ['/dashboard/rotas', '/dashboard?rotaId=1', '/viagens/1/localizacao']) {
      assert.equal((await pedir(caminho, { usuario: null })).status, 401);
    }
    assert.equal((await pedir('/viagens/1/localizacao', { usuario: null, body: posicao })).status, 401);
    assert.equal((await pedir('/viagens/1/localizacao', { body: posicao })).status, 403);
    assert.equal((await pedir('/viagens/1/localizacao', { usuario: 3, body: posicao })).status, 403);
    assert.equal((await pedir('/viagens/2/localizacao')).status, 403);
    assert.equal((await pedir('/dashboard?rotaId=1', { usuario: 4 })).status, 403);
    assert.deepEqual((await pedir('/dashboard/rotas')).dados.map((r) => r.id).sort(), [1, 3]);
    assert.equal((await pedir('/dashboard/rotas', { usuario: 1 })).dados.some((r) => [2, 4].includes(r.id)), false);
  });

  await t.test('sem GPS ou sem viagem devolve indisponibilidade, sem inventar previsão', async () => {
    const resposta = await pedir('/viagens/1/localizacao');
    assert.equal(resposta.dados.motivo, 'sem_sinal');
    assert.equal(resposta.dados.localizacao, null);
    assert.equal(resposta.headers.get('cache-control'), 'no-store');
    const dashboard = (await pedir('/dashboard?rotaId=3')).dados;
    assert.equal(dashboard.viagem, null);
    assert.equal(dashboard.monitoramento.motivo, 'sem_viagem');
    assert.deepEqual(dashboard.pontos, []);
  });

  await t.test('valida coordenadas, velocidades, JSON e identificadores sem gravar', async () => {
    const invalidos = [null, {}, { ...posicao, latitude: 91 }, { ...posicao, longitude: -181 },
      { ...posicao, latitude: '12' }, { ...posicao, latitude: null }, { ...posicao, latitude: false },
      { ...posicao, velocidade: -1 }, { ...posicao, velocidade: 181 }, { ...posicao, velocidade: '60' }];
    for (const body of invalidos) assert.equal((await enviar(body)).status, 400);
    for (const id of ['0', '-1', '1.2', '2147483648', 'abc']) {
      assert.equal((await pedir(`/viagens/${id}/localizacao`)).status, 400);
      assert.equal((await pedir(`/dashboard?rotaId=${id}`)).status, 400);
    }
    assert.equal((await pedir('/dashboard')).status, 400);
    assert.equal((await pedir('/viagens/99999/localizacao')).status, 404);
    assert.equal((await pedir('/dashboard?rotaId=99999')).status, 404);
    const malformado = await fetch(`${base}/viagens/1/localizacao`, {
      method: 'POST', headers: { Authorization: `Bearer ${tokens[1]}`, 'Content-Type': 'application/json' }, body: '{',
    });
    assert.equal(malformado.status, 400);
    assert.equal((await cliente.query('SELECT COUNT(*)::int AS n FROM localizacoes')).rows[0].n, 0);
  });

  await t.test('grava na viagem correta com horário do servidor e devolve a última posição', async () => {
    const inicio = Date.now();
    assert.equal((await enviar()).status, 201);
    const enviado = await enviar({ ...posicao, latitude: -26.962, registradoEm: '2099-01-01' });
    assert.equal(enviado.status, 201);
    assert.ok(new Date(enviado.dados.localizacao.registradoEm).getTime() >= inicio);
    assert.ok(new Date(enviado.dados.localizacao.registradoEm).getTime() <= Date.now());
    const ultima = (await pedir('/viagens/1/localizacao')).dados;
    assert.equal(ultima.localizacao.id, enviado.dados.localizacao.id);
    assert.equal(ultima.localizacao.latitude, -26.962);
    assert.equal(ultima.localizacao.viagemId, 1);
    assert.equal((await pedir('/viagens/2/localizacao', { usuario: 3 })).dados.localizacao, null);
    assert.equal((await pedir('/dashboard?rotaId=1')).dados.monitoramento.localizacao.id, enviado.dados.localizacao.id);
  });

  await t.test('dashboard calcula previsão e lê status, ponto do check-in e retorno', async () => {
    const dados = (await pedir('/dashboard?rotaId=1')).dados;
    assert.equal(dados.aluno.status, 'confirmado');
    assert.equal(dados.aluno.pontoEmbarqueId, 2);
    assert.equal(dados.aluno.origemPonto, 'checkin');
    assert.equal(dados.aluno.retorna, false);
    assert.ok(dados.monitoramento.previsoes.find((p) => p.pontoEmbarqueId === 2).minutos > 0);
    assert.equal(dados.monitoramento.previsoes.find((p) => p.pontoEmbarqueId === 3).motivo, 'ponto_sem_coordenadas');
    const pendente = (await pedir('/dashboard?rotaId=1', { usuario: 5 })).dados.aluno;
    assert.equal(pendente.status, 'pendente');
    assert.equal(pendente.origemPonto, 'padrao');
    const ausente = (await pedir('/dashboard?rotaId=1', { usuario: 6 })).dados.aluno;
    assert.equal(ausente.status, 'nao_utilizara');
    assert.equal(ausente.pontoEmbarqueId, null);
    assert.equal((await pedir('/dashboard?rotaId=1', { usuario: 1 })).dados.aluno, null);
    await cliente.query('UPDATE checkins SET retorna = TRUE, ponto_embarque_id = 1 WHERE aluno_id = 2');
    const atualizado = (await pedir('/dashboard?rotaId=1')).dados.aluno;
    assert.equal(atualizado.retorna, true);
    assert.equal(atualizado.pontoEmbarqueId, 1);
  });

  await t.test('reutiliza avisos gerais e da rota, preservando criação pelo organizador', async () => {
    assert.deepEqual((await pedir('/avisos?rotaId=1')).dados.map((a) => a.mensagem).sort(), ['Aviso A', 'Geral']);
    assert.deepEqual((await pedir('/avisos')).dados.map((a) => a.mensagem).sort(), ['Aviso A', 'Geral']);
    assert.deepEqual((await pedir('/avisos', { usuario: 4 })).dados.map((a) => a.mensagem).sort(), ['Aviso B', 'Geral']);
    assert.equal((await pedir('/avisos?rotaId=2')).status, 403);
    assert.equal((await pedir('/avisos?rotaId=2', { usuario: 1 })).status, 403);
    assert.equal((await pedir('/avisos?rotaId=1e2')).status, 400);
    assert.deepEqual((await pedir('/avisos?gerais=true')).dados.map((a) => a.mensagem), ['Geral']);
    assert.equal((await pedir('/avisos', { body: { mensagem: 'Sem permissão' } })).status, 403);
    assert.equal((await pedir('/avisos', { usuario: 1, body: { mensagem: 'Novo aviso', rotaId: 1 } })).status, 201);
    assert.ok((await pedir('/avisos?rotaId=1')).dados.some((a) => a.mensagem === 'Novo aviso'));
  });

  await t.test('leitura do mapa e dashboard não altera banco nem check-in', async () => {
    const snapshot = async () => (await cliente.query(`SELECT
      (SELECT json_agg(c ORDER BY id) FROM checkins c) AS checkins,
      (SELECT json_agg(l ORDER BY id) FROM localizacoes l) AS localizacoes,
      (SELECT json_agg(v ORDER BY id) FROM viagens v) AS viagens`)).rows[0];
    const antes = await snapshot();
    await pedir('/dashboard?rotaId=1');
    await pedir('/viagens/1/localizacao');
    assert.deepEqual(await snapshot(), antes);
  });

  await t.test('GPS vencido, futuro e viagem encerrada não geram posição atual nem previsão', async () => {
    await cliente.query("UPDATE localizacoes SET registrado_em = NOW() - INTERVAL '31 seconds'");
    let dados = (await pedir('/dashboard?rotaId=1')).dados.monitoramento;
    assert.equal(dados.motivo, 'sinal_desatualizado');
    assert.equal(dados.localizacao, null);
    assert.deepEqual(dados.previsoes, []);
    assert.ok(dados.ultimaAtualizacao);
    await cliente.query("UPDATE localizacoes SET registrado_em = NOW() + INTERVAL '1 minute'");
    assert.equal((await pedir('/viagens/1/localizacao')).dados.motivo, 'dados_invalidos');
    await cliente.query("UPDATE localizacoes SET registrado_em = NOW() - INTERVAL '31 seconds'");
    assert.equal((await enviar()).status, 201);
    assert.equal((await pedir('/viagens/1/localizacao')).dados.disponivel, true);
    for (const id of [3, 4, 5, 6, 7]) assert.equal((await enviar(posicao, id)).status, 409);
  });

  await t.test('velocidade ausente ou zero mantém mapa e retira apenas a previsão distante', async () => {
    for (const velocidade of [null, 0]) {
      await enviar({ ...posicao, velocidade });
      const dados = (await pedir('/dashboard?rotaId=1')).dados.monitoramento;
      assert.equal(dados.disponivel, true);
      assert.equal(dados.previsoes.find((p) => p.pontoEmbarqueId === 2).minutos, null);
    }
  });

  await t.test('simulador faz login e envia deslocamento à API real sem imprimir credenciais', async () => {
    await cliente.query('DELETE FROM pontos_embarque WHERE id = 3');
    const caminhoSimulador = resolve(__dirname, '../scripts/simularGps.js');
    const opcoes = {
      cwd: resolve(__dirname, '..'), windowsHide: true,
      env: { ...process.env, GPS_API_URL: base, GPS_TOKEN: '', GPS_EMAIL: 'org@teste.local', GPS_SENHA: senha },
    };
    const { stdout } = await promisify(execFile)(process.execPath, [caminhoSimulador, '--listar-rotas'], opcoes);
    assert.ok(stdout.includes('Rota A'));
    assert.equal(stdout.includes('Rota B'), false);
    assert.equal(stdout.includes(senha), false);
    const filho = spawn(process.execPath, [resolve(__dirname, '../scripts/simularGps.js'),
      '--rota', '1', '--intervalo', '500', '--envios', '3'], opcoes);
    let saida = '';
    filho.stdout.on('data', (dados) => { saida += dados; });
    filho.stderr.on('data', (dados) => { saida += dados; });
    const [codigo] = await once(filho, 'close');
    assert.equal(codigo, 0, saida);
    assert.ok(saida.includes('#3:'));
    assert.equal(saida.includes(senha), false);
    assert.equal(saida.includes(tokens[1]), false);
    const ultima = (await pedir('/viagens/1/localizacao')).dados.localizacao;
    assert.ok(ultima.latitude < posicao.latitude);
    assert.ok(ultima.longitude < posicao.longitude);
  });

  await t.test('cadastro, viagem e QR da Pessoa B alimentam o mapa, a previsão e o check-in da Pessoa D', async () => {
    const formulario = {
      nome: 'Rota cadastrada pela API',
      horarioSaida: '18:00',
      prazoCheckin: '24:00',
      pontos: [
        { nome: 'Praça com GPS', latitude: -26.9614, longitude: -52.5352 },
        { nome: 'Trevo com GPS', latitude: -26.9681, longitude: -52.5419 },
        'Ponto no formato anterior',
      ],
    };
    for (const pontoInvalido of [
      { nome: 'Coordenada incompleta', latitude: -26.96 },
      { nome: 'Coordenada fora da faixa', latitude: -91, longitude: -52.53 },
    ]) {
      const invalida = await pedir('/rotas', { usuario: 1, body: { ...formulario, pontos: [pontoInvalido] } });
      assert.equal(invalida.status, 400);
    }
    const rotaCriada = await pedir('/rotas', { usuario: 1, body: formulario });
    assert.equal(rotaCriada.status, 201);
    const rotaId = rotaCriada.dados.rota.id;
    const dashboard = `/dashboard?rotaId=${rotaId}`;
    const antes = (await pedir(dashboard, { usuario: 1 })).dados;
    assert.equal(antes.viagem, null);
    assert.deepEqual(antes.pontos.map((p) => [p.latitude, p.longitude]), [
      [-26.9614, -52.5352], [-26.9681, -52.5419], [null, null],
    ]);
    assert.equal((await pedir(dashboard, { usuario: 4 })).status, 403);
    assert.equal((await pedir('/viagens', { usuario: 3, body: { rotaId } })).status, 403);
    const deOutroOrganizador = (await pedir('/viagens/hoje', { usuario: 3 })).dados.rotas;
    assert.equal(deOutroOrganizador.some((r) => r.rotaId === rotaId), false);

    const iniciou = await pedir('/viagens', { usuario: 1, body: { rotaId } });
    assert.equal(iniciou.status, 201);
    const { qrToken, viagemId, status } = iniciou.dados;
    assert.equal(status, 'em_andamento');
    assert.match(qrToken, /^[0-9a-f]{32}$/);
    const repetiu = await pedir('/viagens', { usuario: 1, body: { rotaId } });
    assert.equal(repetiu.dados.viagemId, viagemId);
    assert.equal(repetiu.dados.qrToken, qrToken);
    const hojeOrganizador = (await pedir('/viagens/hoje', { usuario: 1 })).dados;
    assert.equal(hojeOrganizador.data, hoje());
    assert.equal(hojeOrganizador.rotas.find((r) => r.rotaId === rotaId).status, 'em_andamento');

    const qr = await pedir('/checkins/validar', { usuario: 4, body: { codigo: qrToken } });
    assert.equal(qr.status, 200);
    assert.equal(qr.dados.rota.id, rotaId);
    const [praca, trevo] = qr.dados.pontos;
    const confirmar = (pontoEmbarqueId, retorna) => pedir('/checkins/presenca', {
      usuario: 4, body: { codigo: qrToken, pontoEmbarqueId, retorna },
    });
    assert.equal((await confirmar(4, true)).status, 400); // Ponto de outra rota.
    assert.equal((await confirmar(praca.id, true)).status, 200);
    assert.equal((await enviar(posicao, viagemId)).status, 201);
    assert.equal((await pedir(`/viagens/${viagemId}/localizacao`, { usuario: 4 })).dados.localizacao.viagemId, viagemId);
    const primeira = (await pedir(dashboard, { usuario: 4 })).dados;
    assert.equal(primeira.aluno.status, 'confirmado');
    assert.equal(primeira.aluno.pontoEmbarqueId, praca.id);
    assert.equal(primeira.monitoramento.previsoes.find((p) => p.pontoEmbarqueId === praca.id).minutos, 0);
    assert.equal(primeira.viagem.qrToken, undefined);
    assert.equal((await confirmar(trevo.id, false)).status, 200);
    const alterada = (await pedir(dashboard, { usuario: 4 })).dados;
    assert.equal(alterada.aluno.pontoEmbarqueId, trevo.id);
    assert.equal(alterada.aluno.retorna, false);
    assert.ok(alterada.monitoramento.previsoes.find((p) => p.pontoEmbarqueId === trevo.id).minutos > 0);
    const painel = await pedir(`/passageiros?rotaId=${rotaId}&data=${hoje()}&busca=Externo`, { usuario: 1 });
    assert.equal(painel.status, 200);
    assert.deepEqual(painel.dados.passageiros.map((p) => [p.alunoId, p.status, p.pontoEmbarque, p.retorna]), [
      [4, 'confirmado', 'Trevo com GPS', false],
    ]);

    await cliente.query("UPDATE rotas SET prazo_checkin = '00:00' WHERE id = $1", [rotaId]);
    assert.equal((await confirmar(praca.id, true)).status, 409);
    const encerrado = (await pedir(dashboard, { usuario: 4 })).dados.aluno;
    assert.equal(encerrado.prazoEncerrado, true);
    assert.equal(encerrado.pontoEmbarqueId, trevo.id);
  });

  await t.test('iniciar promove viagem preexistente agendada sem reabrir viagens encerradas', async () => {
    const iniciar = (rotaId) => pedir('/viagens', { usuario: 1, body: { rotaId } });
    const agendada = await iniciar(5);
    assert.equal(agendada.status, 201);
    assert.equal(agendada.dados.viagemId, 4);
    assert.equal(agendada.dados.status, 'em_andamento');
    for (const rotaId of [4, 6, 7]) assert.equal((await iniciar(rotaId)).status, 409);
  });

  await t.test('trajeto do simulador confirma passagem com e sem leitura exata e reinicia na próxima viagem', async () => {
    const { criarTrajeto } = require('../scripts/simularGps');
    const resposta = await pedir('/rotas', { usuario: 1, body: {
      nome: 'Rota de passagem', horarioSaida: '18:00', prazoCheckin: '23:59',
      pontos: [
        { nome: 'Início', latitude: 0, longitude: 0 },
        { nome: 'Embarque', latitude: 0, longitude: 0.0009 },
        { nome: 'Próximo', latitude: 0, longitude: 0.0027 },
      ],
    } });
    assert.equal(resposta.status, 201);
    const rotaId = resposta.dados.rota.id;
    const painel = async () => (await pedir('/dashboard?rotaId=' + rotaId, { usuario: 1 })).dados;
    const iniciar = async () => {
      const inicio = await pedir('/viagens', { usuario: 1, body: { rotaId } });
      assert.equal(inicio.status, 201);
      return inicio.dados.viagemId;
    };
    const [, embarque, proximo] = (await painel()).pontos;
    const primeiraViagem = await iniciar();
    const percurso = [...criarTrajeto((await painel()).pontos, 180, 1000)];
    const indiceEmbarque = percurso.findIndex((p) => p.longitude === embarque.longitude);
    assert.ok(indiceEmbarque > 1);
    const previsao = (resultado, ponto = embarque) =>
      resultado.monitoramento.previsoes.find((p) => p.pontoEmbarqueId === ponto.id);
    async function alimentar(viagemId, amostras) {
      const resultados = [];
      for (const [i, amostra] of amostras.entries()) {
        if (i) await new Promise((resolve) => setTimeout(resolve, 1000));
        assert.equal((await enviar(amostra, viagemId)).status, 201);
        resultados.push(await painel());
      }
      return resultados;
    }

    const totalEnvios = indiceEmbarque + 3;
    const simulador = spawn(process.execPath, [resolve(__dirname, '../scripts/simularGps.js'),
      '--rota', String(rotaId), '--intervalo', '1000', '--velocidade', '180',
      '--envios', String(totalEnvios)], {
      cwd: resolve(__dirname, '..'), windowsHide: true,
      env: { ...process.env, GPS_API_URL: base, GPS_TOKEN: tokens[1] },
    });
    const terminou = once(simulador, 'close');
    let errosSimulador = '';
    simulador.stderr.on('data', (dados) => { errosSimulador += dados; });
    const primeira = [];
    try {
      for await (const linha of createInterface({ input: simulador.stdout })) {
        if (linha.startsWith('#')) primeira.push(await painel());
      }
      assert.equal((await terminou)[0], 0, errosSimulador);
    } finally {
      if (simulador.exitCode === null) simulador.kill();
    }
    assert.equal(primeira.length, totalEnvios);
    assert.equal(primeira[0].viagem.id, primeiraViagem);
    assert.ok(previsao(primeira[0]).minutos > 0);
    assert.ok(previsao(primeira[1]).distanciaKm < previsao(primeira[0]).distanciaKm);
    assert.equal(previsao(primeira[indiceEmbarque]).motivo, 'proximo_ao_ponto');
    for (const depois of primeira.slice(indiceEmbarque + 1)) {
      assert.equal(previsao(depois).motivo, 'ponto_percorrido');
      assert.equal(previsao(depois).minutos, null);
      assert.ok(previsao(depois, proximo).minutos > 0);
    }

    await cliente.query("UPDATE localizacoes SET registrado_em = registrado_em - INTERVAL '31 seconds' WHERE viagem_id = $1", [primeiraViagem]);
    const vencida = await painel();
    assert.equal(vencida.monitoramento.motivo, 'sinal_desatualizado');
    assert.equal(vencida.monitoramento.localizacao, null);
    assert.equal(previsao(vencida).motivo, 'ponto_percorrido');
    assert.equal(previsao(vencida, proximo), undefined);
    assert.equal((await enviar(percurso[0], primeiraViagem)).status, 201);
    assert.equal(previsao(await painel()).motivo, 'ponto_percorrido');

    // O schema permite uma viagem por rota e dia. Simula a passagem para o dia seguinte.
    await cliente.query('UPDATE viagens SET data = data - 1 WHERE id = $1', [primeiraViagem]);
    const novaViagem = await iniciar();
    assert.notEqual(novaViagem, primeiraViagem);
    assert.deepEqual((await painel()).monitoramento.previsoes, []);
    const comIntervalo = percurso.slice(0, indiceEmbarque + 3).filter((_, i) => i !== indiceEmbarque);
    assert.equal(comIntervalo.some((p) => p.longitude === embarque.longitude), false);
    const segunda = await alimentar(novaViagem, comIntervalo);
    assert.ok(previsao(segunda[0]).minutos > 0);
    assert.equal(previsao(segunda[indiceEmbarque]).motivo, 'ponto_percorrido');
    assert.equal(previsao(segunda.at(-1)).motivo, 'ponto_percorrido');
    assert.ok(previsao(segunda.at(-1), proximo).minutos > 0);
  });
});
