require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../src/models');

async function criarRotaDemonstracao(consultar, orgId, eduardaId) {
  const [rota] = await consultar(
    `INSERT INTO rotas (nome, descricao, organizador_id, horario_saida, horario_retorno, prazo_checkin)
     SELECT 'Demonstração', 'Rota demonstrativa', :orgId, TIME '18:00', TIME '22:30', TIME '23:59'
     WHERE NOT EXISTS (
       SELECT 1 FROM rotas WHERE organizador_id = :orgId AND nome = 'Demonstração'
     )
     RETURNING id`,
    { type: QueryTypes.SELECT, replacements: { orgId } },
  );
  if (!rota) return false;

  const pontos = await consultar(
    `INSERT INTO pontos_embarque (rota_id, nome, latitude, longitude, ordem)
     VALUES
       (:rotaId, 'Praça de validação', -26.961400, -52.535200, 1),
       (:rotaId, 'Trevo de validação', -26.961400, -52.537000, 2),
       (:rotaId, 'Terminal de validação', -26.961400, -52.548020, 3)
     RETURNING id, ordem`,
    { type: QueryTypes.SELECT, replacements: { rotaId: rota.id } },
  );
  const pracaId = pontos.find((ponto) => ponto.ordem === 1).id;
  const trevoId = pontos.find((ponto) => ponto.ordem === 2).id;

  await consultar(
    `INSERT INTO rota_passageiros (rota_id, aluno_id, ponto_embarque_padrao_id)
     VALUES (:rotaId, :eduardaId, :pracaId)`,
    { replacements: { rotaId: rota.id, eduardaId, pracaId } },
  );

  const [viagem] = await consultar(
    `INSERT INTO viagens (rota_id, data, status)
     VALUES (:rotaId, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date, 'em_andamento')
     RETURNING id`,
    { type: QueryTypes.SELECT, replacements: { rotaId: rota.id } },
  );
  await consultar(
    `INSERT INTO checkins (viagem_id, aluno_id, ponto_embarque_id, vai, retorna)
     VALUES (:viagemId, :eduardaId, :trevoId, TRUE, FALSE)`,
    { replacements: { viagemId: viagem.id, eduardaId, trevoId } },
  );
  return true;
}

async function seed() {
  const somenteDemonstracao = process.argv.includes('--demonstracao');
  const senhaHash = somenteDemonstracao ? null : await bcrypt.hash('123456', 10);
  const resultado = await sequelize.transaction(async (transaction) => {
    const consultar = (sql, options = {}) => sequelize.query(sql, { ...options, transaction });
    // As outras tabelas dependem de usuários por chaves estrangeiras.
    // O bloqueio impede dois seeds de passarem juntos pela verificação.
    await consultar('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    if (somenteDemonstracao) {
      const contas = await consultar(
        `SELECT id, perfil FROM usuarios
         WHERE (email = 'organizador@transporte.com' AND perfil = 'organizador')
            OR (email = 'eduarda@aluno.com' AND perfil = 'aluno')`,
        { type: QueryTypes.SELECT },
      );
      const organizador = contas.find((conta) => conta.perfil === 'organizador');
      const eduarda = contas.find((conta) => conta.perfil === 'aluno');
      if (!organizador || !eduarda) return 'semContas';
      return await criarRotaDemonstracao(consultar, organizador.id, eduarda.id)
        ? 'demonstracaoCriada'
        : 'demonstracaoExistente';
    }

    const [estado] = await consultar('SELECT EXISTS (SELECT 1 FROM usuarios) AS ocupado', {
      type: QueryTypes.SELECT,
    });
    if (estado.ocupado) return 'bancoOcupado';

    const [usuarios] = await consultar(
      `
      INSERT INTO usuarios (nome, email, senha_hash, perfil, telefone, instituicao, curso, cidade_origem)
      VALUES
        ('Carlos Organizador', 'organizador@transporte.com', :senhaHash, 'organizador', '(49) 99999-0001', NULL, NULL, 'Xaxim'),
        ('Ana Silva', 'ana@aluno.com', :senhaHash, 'aluno', '(49) 99999-1111', 'Unochapecó', 'Ciência da Computação', 'Xaxim'),
        ('Bruno Souza', 'bruno@aluno.com', :senhaHash, 'aluno', '(49) 99999-2222', 'UFFS', 'Engenharia Ambiental', 'Xaxim'),
        ('Camila Costa', 'camila@aluno.com', :senhaHash, 'aluno', '(49) 99999-3333', 'Unoesc', 'Direito', 'Xaxim'),
        ('Diego Martins', 'diego@aluno.com', :senhaHash, 'aluno', '(49) 99999-4444', 'Unochapecó', 'Administração', 'Cordilheira Alta'),
        ('Eduarda Lima', 'eduarda@aluno.com', :senhaHash, 'aluno', '(49) 99999-5555', 'IFSC', 'Engenharia Mecânica', 'Cordilheira Alta')
      RETURNING id, nome, perfil;
      `,
      { replacements: { senhaHash } }
    );

    const orgId = usuarios[0].id;
    const [ana, bruno, camila, diego, eduarda] = usuarios.slice(1);

    const [rotas] = await consultar(
      `
      INSERT INTO rotas (nome, descricao, organizador_id, horario_saida, horario_retorno, prazo_checkin, ativa)
      VALUES
        ('Xaxim -> Unochapecó (Noturno)', 'Linha principal via BR-282 passando por Cordilheira Alta', :orgId, '18:00:00', '22:30:00', '17:00:00', TRUE),
        ('Xaxim -> UFFS / IFSC (Noturno)', 'Linha direta para campus UFFS e IFSC', :orgId, '18:10:00', '22:40:00', '17:15:00', TRUE)
      RETURNING id, nome;
      `,
      { replacements: { orgId } }
    );

    const rota1Id = rotas[0].id;
    const rota2Id = rotas[1].id;

    const [pontos] = await consultar(
      `
      INSERT INTO pontos_embarque (rota_id, nome, endereco, latitude, longitude, ordem)
      VALUES
        (:rota1Id, 'Praça Frei Bruno (Centro)', 'Av. Plínio Arlindo de Nes, Xaxim', -26.961400, -52.535200, 1),
        (:rota1Id, 'Posto Alfa BR-282', 'Trevo Principal, Xaxim', -26.968100, -52.541900, 2),
        (:rota1Id, 'Trevo Cordilheira Alta', 'Acesso Centro, Cordilheira Alta', -26.985500, -52.608300, 3),
        (:rota2Id, 'Terminal Rodoviário Xaxim', 'Rua André Lunardi, Xaxim', -26.959800, -52.533100, 1)
      RETURNING id, nome;
      `,
      { replacements: { rota1Id, rota2Id } }
    );

    const [pontoPraca, pontoPosto, pontoCordilheira, pontoRodoviaria] = pontos;

    await consultar(
      `
      INSERT INTO rota_passageiros (rota_id, aluno_id, ponto_embarque_padrao_id)
      VALUES
        (:rota1Id, :anaId, :pontoPraca),
        (:rota1Id, :brunoId, :pontoPosto),
        (:rota1Id, :camilaId, :pontoPraca),
        (:rota1Id, :diegoId, :pontoCordilheira),
        (:rota2Id, :eduardaId, :pontoRodoviaria);
      `,
      {
        replacements: {
          rota1Id,
          rota2Id,
          anaId: ana.id,
          brunoId: bruno.id,
          camilaId: camila.id,
          diegoId: diego.id,
          eduardaId: eduarda.id,
          pontoPraca: pontoPraca.id,
          pontoPosto: pontoPosto.id,
          pontoCordilheira: pontoCordilheira.id,
          pontoRodoviaria: pontoRodoviaria.id,
        },
      }
    );

    const [viagens] = await consultar(
      `
      INSERT INTO viagens (rota_id, data, status)
      VALUES
        (:rota1Id, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date, 'em_andamento'),
        (:rota2Id, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date, 'agendada')
      RETURNING id;
      `,
      { replacements: { rota1Id, rota2Id } }
    );

    const viagem1Id = viagens[0].id;

    await consultar(
      `
      INSERT INTO checkins (viagem_id, aluno_id, ponto_embarque_id, vai, retorna)
      VALUES
        (:viagem1Id, :anaId, :pontoPraca, TRUE, TRUE),
        (:viagem1Id, :brunoId, :pontoPosto, TRUE, FALSE),
        (:viagem1Id, :camilaId, NULL, FALSE, FALSE);
      `,
      {
        replacements: {
          viagem1Id,
          anaId: ana.id,
          brunoId: bruno.id,
          camilaId: camila.id,
          pontoPraca: pontoPraca.id,
          pontoPosto: pontoPosto.id,
        },
      }
    );

    await consultar(
      `
      INSERT INTO localizacoes (viagem_id, latitude, longitude, velocidade)
      VALUES (:viagem1Id, -26.972000, -52.565000, 62.50);
      `,
      { replacements: { viagem1Id } }
    );

    await consultar(
      `
      INSERT INTO avisos (autor_id, rota_id, mensagem)
      VALUES
        (:orgId, NULL, 'Lembrete: confirmem o check-in até às 17h para garantir vaga no ônibus.'),
        (:orgId, :rota1Id, 'Atenção Rota 1: embarque na Praça Frei Bruno será em frente à farmácia hoje.');
      `,
      { replacements: { orgId, rota1Id } }
    );

    await criarRotaDemonstracao(consultar, orgId, eduarda.id);
    return 'seedCompleto';
  });

  if (resultado === 'semContas') {
    console.error('A rota Demonstração precisa das contas organizador@transporte.com e eduarda@aluno.com. Em um banco vazio, use npm run seed.');
    process.exitCode = 1;
    return;
  }
  const mensagens = {
    seedCompleto: 'Dados de demonstração inseridos.',
    bancoOcupado: 'O banco já contém usuários. O seed não alterou os dados.',
    demonstracaoCriada: 'Rota Demonstração criada com a viagem de hoje e o check-in da Eduarda.',
    demonstracaoExistente: 'A rota Demonstração já existe. O seed não alterou os dados.',
  };
  console.log(mensagens[resultado]);
}

seed()
  .catch((erro) => {
    console.error('Não foi possível inserir os dados de demonstração.', erro.parent?.code || erro.name);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
