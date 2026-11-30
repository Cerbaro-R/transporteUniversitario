const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const { hoje, idValido } = require('../utils/monitoramento');

module.exports = {
  // GET /viagens/hoje — rotas ativas do organizador e suas viagens do dia.
  async listarHoje(req, res) {
    try {
      const data = hoje();
      const rotas = await sequelize.query(
        `SELECT r.id AS "rotaId",
                r.nome AS "rotaNome",
                v.id AS "viagemId",
                v.qr_token AS "qrToken",
                v.status AS "status"
         FROM rotas r
         LEFT JOIN viagens v ON v.rota_id = r.id AND v.data = :data
         WHERE r.organizador_id = :organizadorId AND r.ativa = TRUE
         ORDER BY r.nome`,
        { replacements: { data, organizadorId: req.usuario.id }, type: QueryTypes.SELECT }
      );
      return res.json({ data: data, rotas: rotas });
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível listar as viagens.' });
    }
  },

  // POST /viagens  { rotaId } — inicia a viagem de hoje (idempotente)
  async iniciar(req, res) {
    try {
      if (!idValido(req.body?.rotaId)) {
        return res.status(400).json({ message: 'Informe a rota.' });
      }
      const rotaId = Number(req.body.rotaId);

      const rotas = await sequelize.query(
        'SELECT nome, ativa, organizador_id AS "organizadorId" FROM rotas WHERE id = :rotaId',
        { replacements: { rotaId: rotaId }, type: QueryTypes.SELECT }
      );
      if (!rotas[0]) {
        return res.status(404).json({ message: 'Rota não encontrada.' });
      }
      if (rotas[0].organizadorId !== req.usuario.id) {
        return res.status(403).json({ message: 'Permissão insuficiente para iniciar esta viagem.' });
      }
      if (!rotas[0].ativa) {
        return res.status(409).json({ message: 'Esta rota está inativa.' });
      }

      const token = crypto.randomBytes(16).toString('hex');
      const linhas = await sequelize.query(
        `INSERT INTO viagens (rota_id, data, qr_token, status)
         VALUES (:rotaId, :data, :token, 'em_andamento')
         ON CONFLICT (rota_id, data)
         DO UPDATE SET qr_token = COALESCE(viagens.qr_token, EXCLUDED.qr_token),
                       status = EXCLUDED.status, updated_at = NOW()
         WHERE viagens.status IN ('agendada', 'em_andamento')
         RETURNING id AS "viagemId", qr_token AS "qrToken", status`,
        {
          replacements: { rotaId: rotaId, data: hoje(), token: token },
          type: QueryTypes.SELECT,
        }
      );
      if (!linhas[0]) {
        return res.status(409).json({ message: 'A viagem de hoje foi concluída ou cancelada.' });
      }

      return res.status(201).json({
        rotaId: rotaId,
        rotaNome: rotas[0].nome,
        viagemId: linhas[0].viagemId,
        qrToken: linhas[0].qrToken,
        status: linhas[0].status,
      });
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível iniciar a viagem.' });
    }
  },
};
