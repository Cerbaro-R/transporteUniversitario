const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');

// Usa as tabelas do schema.sql e consultas parametrizadas, como o painel existente.
const selecionar = (sql, replacements = {}) => sequelize.query(sql, {
  replacements, type: QueryTypes.SELECT,
});

module.exports = {
  listarRotas(usuario) {
    return selecionar(
      `SELECT r.id, r.nome FROM rotas r
       WHERE r.ativa = TRUE AND (
         (:perfil = 'organizador' AND r.organizador_id = :usuarioId)
         OR (:perfil = 'aluno' AND EXISTS (
           SELECT 1 FROM rota_passageiros rp WHERE rp.rota_id = r.id AND rp.aluno_id = :usuarioId
         ))
       ) ORDER BY r.nome`,
      { perfil: usuario.perfil, usuarioId: usuario.id }
    );
  },

  async buscarRota(id, usuario) {
    const [rota] = await selecionar(
      `SELECT r.id, r.nome, r.descricao, r.ativa, r.organizador_id AS "organizadorId",
         r.horario_saida AS "horarioSaida", r.horario_retorno AS "horarioRetorno",
         r.prazo_checkin AS "prazoCheckin",
         EXISTS (SELECT 1 FROM rota_passageiros rp
           WHERE rp.rota_id = r.id AND rp.aluno_id = :usuarioId) AS "alunoVinculado"
       FROM rotas r WHERE r.id = :id`,
      { id, usuarioId: usuario.id }
    );
    return rota;
  },

  async buscarViagem(id) {
    const [viagem] = await selecionar(
      'SELECT id, rota_id AS "rotaId", data, status FROM viagens WHERE id = :id', { id }
    );
    return viagem;
  },

  async buscarViagemDoDia(rotaId, data) {
    const [viagem] = await selecionar(
      'SELECT id, rota_id AS "rotaId", data, status FROM viagens WHERE rota_id = :rotaId AND data = :data',
      { rotaId, data }
    );
    return viagem || null;
  },

  listarPontos(rotaId) {
    return selecionar(
      `SELECT id, nome, endereco, ordem, latitude::float8 AS latitude,
         longitude::float8 AS longitude FROM pontos_embarque
       WHERE rota_id = :rotaId ORDER BY ordem, id`, { rotaId }
    );
  },

  async buscarCheckin(rotaId, alunoId, viagemId) {
    const [aluno] = await selecionar(
      `SELECT CASE WHEN c.id IS NULL THEN 'pendente' WHEN c.vai THEN 'confirmado'
         ELSE 'nao_utilizara' END AS status,
         c.id AS "checkinId", c.vai, CASE WHEN c.vai THEN c.retorna END AS retorna,
         CASE WHEN c.vai THEN pe.id WHEN c.id IS NULL THEN pp.id END AS "pontoEmbarqueId",
         CASE WHEN c.vai THEN 'checkin' WHEN c.id IS NULL AND pp.id IS NOT NULL THEN 'padrao'
         END AS "origemPonto", c.updated_at AS "atualizadoEm"
       FROM rota_passageiros rp
       LEFT JOIN checkins c ON c.aluno_id = rp.aluno_id AND c.viagem_id = :viagemId
       LEFT JOIN pontos_embarque pe ON pe.id = c.ponto_embarque_id AND pe.rota_id = rp.rota_id
       LEFT JOIN pontos_embarque pp ON pp.id = rp.ponto_embarque_padrao_id AND pp.rota_id = rp.rota_id
       WHERE rp.rota_id = :rotaId AND rp.aluno_id = :alunoId`,
      { rotaId, alunoId, viagemId }
    );
    return aluno || null;
  },

  async ultimaLocalizacao(viagemId) {
    const [localizacao] = await selecionar(
      `SELECT id, viagem_id AS "viagemId", latitude::float8 AS latitude,
         longitude::float8 AS longitude, velocidade::float8 AS velocidade,
         registrado_em AS "registradoEm" FROM localizacoes WHERE viagem_id = :viagemId
       ORDER BY registrado_em DESC, id DESC LIMIT 1`, { viagemId }
    );
    return localizacao || null;
  },

  historicoLocalizacoes(viagemId) {
    return selecionar(
      `SELECT id, viagem_id AS "viagemId", latitude::float8 AS latitude,
         longitude::float8 AS longitude, velocidade::float8 AS velocidade,
         registrado_em AS "registradoEm" FROM localizacoes WHERE viagem_id = :viagemId
       ORDER BY registrado_em, id`, { viagemId }
    );
  },

  async registrarLocalizacao(viagemId, dados) {
    const [registros] = await sequelize.query(
      `INSERT INTO localizacoes (viagem_id, latitude, longitude, velocidade)
       VALUES (:viagemId, :latitude, :longitude, :velocidade)
       RETURNING id, viagem_id AS "viagemId", latitude::float8 AS latitude,
         longitude::float8 AS longitude, velocidade::float8 AS velocidade,
         registrado_em AS "registradoEm"`,
      { replacements: { viagemId, latitude: dados.latitude, longitude: dados.longitude,
        velocidade: dados.velocidade ?? null } }
    );
    return registros[0];
  },
};
