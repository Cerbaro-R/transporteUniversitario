const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const { hoje, horarioAtual } = require('../utils/monitoramento');

// Acha a viagem de hoje pelo token do QR e traz o ponto padrão do aluno (se já estiver vinculado)
async function buscarViagemDoQr(codigo, alunoId, agora) {
  const viagens = await sequelize.query(
    `SELECT v.id, v.rota_id AS "rotaId", r.nome AS "rotaNome",
            rp.ponto_embarque_padrao_id AS "pontoPadraoId",
            r.prazo_checkin AS "prazoCheckin"
     FROM viagens v
     JOIN rotas r ON r.id = v.rota_id
     LEFT JOIN rota_passageiros rp ON rp.rota_id = v.rota_id AND rp.aluno_id = :alunoId
     WHERE v.qr_token = :codigo AND v.data = :data AND r.ativa = TRUE
       AND v.status = 'em_andamento'`,
    { replacements: { codigo, alunoId, data: hoje(agora) }, type: QueryTypes.SELECT }
  );
  return viagens[0];
}

module.exports = {
  // POST /checkins/validar  { codigo }
  // Só confere o QR e devolve os dados da tela. Não grava nada.
  async validar(req, res) {
    try {
      const codigo = (req.body.codigo || '').trim();
      const alunoId = req.usuario.id;

      if (!codigo) {
        return res.status(400).json({ message: 'QR code não informado.' });
      }

      const viagem = await buscarViagemDoQr(codigo, alunoId, new Date());
      if (!viagem) {
        return res.status(404).json({ message: 'QR code inválido ou fora da data da viagem.' });
      }

      const pontos = await sequelize.query(
        'SELECT id, nome FROM pontos_embarque WHERE rota_id = :rotaId ORDER BY ordem',
        { replacements: { rotaId: viagem.rotaId }, type: QueryTypes.SELECT }
      );

      // Se já fez check-in hoje, devolve os valores atuais (permite alterar)
      const existentes = await sequelize.query(
        `SELECT ponto_embarque_id AS "pontoEmbarqueId", retorna
         FROM checkins
         WHERE viagem_id = :viagemId AND aluno_id = :alunoId`,
        { replacements: { viagemId: viagem.id, alunoId: alunoId }, type: QueryTypes.SELECT }
      );

      return res.json({
        rota: { id: viagem.rotaId, nome: viagem.rotaNome },
        pontos: pontos,
        pontoPadraoId: viagem.pontoPadraoId,
        pontoEmbarqueId: existentes[0] ? existentes[0].pontoEmbarqueId : null,
        retorna: existentes[0] ? existentes[0].retorna : null,
      });
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível validar o QR code.' });
    }
  },

  // POST /checkins/presenca  { codigo, pontoEmbarqueId, retorna }
  // Vincula o aluno à rota (se ainda não estiver) e registra/altera o check-in do dia.
  async registrarPresenca(req, res) {
    try {
      const codigo = (req.body.codigo || '').trim();
      const pontoEmbarqueId = Number(req.body.pontoEmbarqueId);
      const retorna = Boolean(req.body.retorna);
      const alunoId = req.usuario.id;

      if (!codigo || !pontoEmbarqueId) {
        return res.status(400).json({ message: 'Informe o QR code e o ponto de embarque.' });
      }

      const agora = new Date();
      const viagem = await buscarViagemDoQr(codigo, alunoId, agora);
      if (!viagem) {
        return res.status(404).json({ message: 'QR code inválido ou fora da data da viagem.' });
      }
      if (horarioAtual(agora) >= viagem.prazoCheckin) {
        return res.status(409).json({ message: 'O prazo do check-in para esta rota terminou.' });
      }

      const pontos = await sequelize.query(
        'SELECT id FROM pontos_embarque WHERE id = :pontoId AND rota_id = :rotaId',
        { replacements: { pontoId: pontoEmbarqueId, rotaId: viagem.rotaId }, type: QueryTypes.SELECT }
      );
      if (!pontos[0]) {
        return res.status(400).json({ message: 'Ponto de embarque inválido para esta rota.' });
      }

      const transacao = await sequelize.transaction();
      try {
        // 1) Vínculo aluno-rota: cria na primeira leitura; nas seguintes mantém o ponto padrão que já existe
        await sequelize.query(
          `INSERT INTO rota_passageiros (rota_id, aluno_id, ponto_embarque_padrao_id)
           VALUES (:rotaId, :alunoId, :pontoId)
           ON CONFLICT (rota_id, aluno_id)
           DO UPDATE SET ponto_embarque_padrao_id =
                           COALESCE(rota_passageiros.ponto_embarque_padrao_id, EXCLUDED.ponto_embarque_padrao_id),
                         updated_at = NOW()`,
          {
            replacements: { rotaId: viagem.rotaId, alunoId: alunoId, pontoId: pontoEmbarqueId },
            type: QueryTypes.INSERT,
            transaction: transacao,
          }
        );

        // 2) Check-in do dia: cria ou altera (UNIQUE (viagem_id, aluno_id) já existe no schema)
        await sequelize.query(
          `INSERT INTO checkins (viagem_id, aluno_id, vai, retorna, ponto_embarque_id)
           VALUES (:viagemId, :alunoId, TRUE, :retorna, :pontoId)
           ON CONFLICT (viagem_id, aluno_id)
           DO UPDATE SET vai = TRUE,
                         retorna = :retorna,
                         ponto_embarque_id = :pontoId,
                         updated_at = NOW()`,
          {
            replacements: {
              viagemId: viagem.id,
              alunoId: alunoId,
              retorna: retorna,
              pontoId: pontoEmbarqueId,
            },
            type: QueryTypes.INSERT,
            transaction: transacao,
          }
        );

        await transacao.commit();
      } catch (erro) {
        await transacao.rollback();
        throw erro;
      }

      return res.json({ message: 'Presença confirmada.' });
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível registrar a presença.' });
    }
  },
};
