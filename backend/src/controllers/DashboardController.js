const Monitoramento = require('../models/Monitoramento');
const { hoje, horarioAtual, idValido, podeAcessarRota, montarMonitoramento } = require('../utils/monitoramento');

module.exports = {
  async rotas(req, res) {
    res.set('Cache-Control', 'no-store');
    return res.json(await Monitoramento.listarRotas(req.usuario));
  },

  async mostrar(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!idValido(req.query.rotaId)) {
      return res.status(400).json({ message: 'Informe uma rota válida.' });
    }
    const rota = await Monitoramento.buscarRota(Number(req.query.rotaId), req.usuario);
    if (!rota) return res.status(404).json({ message: 'Rota não encontrada.' });
    if (!podeAcessarRota(rota, req.usuario)) {
      return res.status(403).json({ message: 'Permissão insuficiente para acessar esta rota.' });
    }
    if (!rota.ativa) return res.status(409).json({ message: 'Esta rota está inativa.' });

    const agora = new Date();
    const data = hoje(agora);
    const [viagem, pontos] = await Promise.all([
      Monitoramento.buscarViagemDoDia(rota.id, data), Monitoramento.listarPontos(rota.id),
    ]);
    const [historico, aluno] = await Promise.all([
      viagem ? Monitoramento.historicoLocalizacoes(viagem.id) : [],
      req.usuario.perfil === 'aluno'
        ? Monitoramento.buscarCheckin(rota.id, req.usuario.id, viagem?.id ?? null) : null,
    ]);
    return res.json({
      data, rota, viagem, pontos,
      aluno: aluno ? { ...aluno, prazoEncerrado: horarioAtual(agora) >= rota.prazoCheckin } : null,
      monitoramento: montarMonitoramento(viagem, historico.at(-1), pontos, new Date(), historico),
    });
  },
};
