const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');

function hoje() {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

module.exports = {
  // GET /viagens/hoje — todas as rotas, com a viagem de hoje (se já foi iniciada)
  async listarHoje(req, res) {
    try {
      const data = hoje();
      const rotas = await sequelize.query(
        `SELECT r.id AS "rotaId",
                r.nome AS "rotaNome",
                v.id AS "viagemId",
                v.qr_token AS "qrToken"
         FROM rotas r
         LEFT JOIN viagens v ON v.rota_id = r.id AND v.data = :data
         ORDER BY r.nome`,
        { replacements: { data: data }, type: QueryTypes.SELECT }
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
      const rotaId = Number(req.body.rotaId);
      if (!rotaId) {
        return res.status(400).json({ message: 'Informe a rota.' });
      }

      const rotas = await sequelize.query(
        'SELECT id, nome FROM rotas WHERE id = :rotaId',
        { replacements: { rotaId: rotaId }, type: QueryTypes.SELECT }
      );
      if (!rotas[0]) {
        return res.status(404).json({ message: 'Rota não encontrada.' });
      }

      const token = crypto.randomBytes(16).toString('hex');
      const linhas = await sequelize.query(
        `INSERT INTO viagens (rota_id, data, qr_token)
         VALUES (:rotaId, :data, :token)
         ON CONFLICT (rota_id, data)
         DO UPDATE SET qr_token = COALESCE(viagens.qr_token, EXCLUDED.qr_token)
         RETURNING id AS "viagemId", qr_token AS "qrToken"`,
        {
          replacements: { rotaId: rotaId, data: hoje(), token: token },
          type: QueryTypes.SELECT,
        }
      );

      return res.status(201).json({
        rotaId: rotaId,
        rotaNome: rotas[0].nome,
        viagemId: linhas[0].viagemId,
        qrToken: linhas[0].qrToken,
      });
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível iniciar a viagem.' });
    }
  },
};