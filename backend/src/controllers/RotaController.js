const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const { coordenadasValidas } = require('../utils/monitoramento');

module.exports = {
  // Os pontos aceitam o nome antigo em texto ou { nome, latitude, longitude }.
  async criar(req, res) {
    const nome = (req.body.nome || '').trim();
    const horarioSaida = req.body.horarioSaida || null;
    const horarioRetorno = req.body.horarioRetorno || null;
    const prazoCheckin = req.body.prazoCheckin || null;
    const organizadorId = req.usuario.id;
    const entradas = Array.isArray(req.body.pontos) ? req.body.pontos : [];
    const pontos = [];
    for (const entrada of entradas) {
      const texto = typeof entrada === 'string' ? entrada : entrada?.nome;
      const ponto = {
        nome: typeof texto === 'string' ? texto.trim() : '',
        latitude: entrada?.latitude ?? null,
        longitude: entrada?.longitude ?? null,
      };
      if (typeof entrada === 'string' && !ponto.nome) continue;
      if (!ponto.nome) return res.status(400).json({ message: 'Informe o nome do ponto de embarque.' });
      const temCoordenadas = ponto.latitude !== null || ponto.longitude !== null;
      if (temCoordenadas && !coordenadasValidas(ponto)) {
        return res.status(400).json({ message: `Informe latitude e longitude válidas para o ponto "${ponto.nome}".` });
      }
      pontos.push(ponto);
    }

    if (!nome) {
      return res.status(400).json({ message: 'Informe o nome da rota.' });
    }
    if (!horarioSaida) {
      return res.status(400).json({ message: 'Informe o horário de saída.' });
    }
    if (!prazoCheckin) {
      return res.status(400).json({ message: 'Informe o prazo do check-in.' });
    }
    if (pontos.length === 0) {
      return res.status(400).json({ message: 'Cadastre ao menos um ponto de embarque.' });
    }

    const transacao = await sequelize.transaction();
    try {
      const rotas = await sequelize.query(
        `INSERT INTO rotas (nome, organizador_id, horario_saida, horario_retorno, prazo_checkin)
         VALUES (:nome, :organizadorId, :horarioSaida, :horarioRetorno, :prazoCheckin)
         RETURNING id, nome`,
        {
          replacements: {
            nome: nome,
            organizadorId: organizadorId,
            horarioSaida: horarioSaida,
            horarioRetorno: horarioRetorno,
            prazoCheckin: prazoCheckin,
          },
          type: QueryTypes.SELECT,
          transaction: transacao,
        }
      );
      const rota = rotas[0];

      for (let i = 0; i < pontos.length; i++) {
        await sequelize.query(
          `INSERT INTO pontos_embarque (rota_id, nome, ordem, latitude, longitude)
           VALUES (:rotaId, :nome, :ordem, :latitude, :longitude)`,
          {
            replacements: { rotaId: rota.id, ordem: i + 1, ...pontos[i] },
            type: QueryTypes.INSERT,
            transaction: transacao,
          }
        );
      }

      await transacao.commit();
      return res.status(201).json({ rota: rota });
    } catch (erro) {
      await transacao.rollback();
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível cadastrar a rota.' });
    }
  },
};
