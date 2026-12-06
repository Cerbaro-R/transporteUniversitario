const { Op } = require('sequelize');
const { Aviso, Usuario } = require('../models');
const Monitoramento = require('../models/Monitoramento');
const { idValido, podeAcessarRota } = require('../utils/monitoramento');

module.exports = {
  // POST /avisos: só organizador (RF10)
  async criar(req, res) {
    try {
      const mensagem = (req.body.mensagem || '').trim();
      const rotaId = req.body.rotaId || null;

      if (!mensagem) {
        return res.status(400).json({
          message: 'A mensagem do aviso é obrigatória.',
          erros: { mensagem: 'A mensagem do aviso é obrigatória.' },
        });
      }

      const aviso = await Aviso.create({
        autorId: req.usuario.id,
        rotaId,
        mensagem,
      });

      return res.status(201).json(aviso);
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível criar o aviso.' });
    }
  },

  // GET /avisos: qualquer usuário logado (RF11)
  // Com ?rotaId=1 devolve os avisos dessa rota + os avisos gerais
  async listar(req, res) {
    try {
      const where = {};
      if (req.query.gerais === 'true') {
        where.rotaId = null;
      } else if (req.query.rotaId !== undefined) {
        if (!idValido(req.query.rotaId)) return res.status(400).json({ message: 'Informe uma rota válida.' });
        const rotaId = Number(req.query.rotaId);
        const rota = await Monitoramento.buscarRota(rotaId, req.usuario);
        if (!rota?.ativa || !podeAcessarRota(rota, req.usuario)) {
          return res.status(403).json({ message: 'Permissão insuficiente para acessar os avisos desta rota.' });
        }
        where[Op.or] = [{ rotaId }, { rotaId: null }];
      } else if (req.usuario.perfil === 'aluno') {
        const rotas = await Monitoramento.listarRotas(req.usuario);
        where[Op.or] = [{ rotaId: { [Op.in]: rotas.map((rota) => rota.id) } }, { rotaId: null }];
      }

      const avisos = await Aviso.findAll({
        where,
        include: [{ model: Usuario, as: 'autor', attributes: ['id', 'nome'] }],
        order: [['createdAt', 'DESC']],
      });

      return res.json(avisos);
    } catch (erro) {
      console.error(erro);
      return res.status(500).json({ message: 'Não foi possível listar os avisos.' });
    }
  },
};
