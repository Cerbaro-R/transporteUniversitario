const Monitoramento = require('../models/Monitoramento');
const { hoje, idValido, validarLocalizacao, podeAcessarRota, montarMonitoramento } = require('../utils/monitoramento');

async function contexto(req, res) {
  if (!idValido(req.params.viagemId)) {
    res.status(400).json({ message: 'Informe um identificador de viagem válido.' });
    return null;
  }
  const viagem = await Monitoramento.buscarViagem(Number(req.params.viagemId));
  if (!viagem) {
    res.status(404).json({ message: 'Viagem não encontrada.' });
    return null;
  }
  const rota = await Monitoramento.buscarRota(viagem.rotaId, req.usuario);
  if (!rota || !podeAcessarRota(rota, req.usuario)) {
    res.status(403).json({ message: 'Permissão insuficiente para acessar esta rota.' });
    return null;
  }
  return { viagem, rota };
}

module.exports = {
  async registrar(req, res) {
    const dados = await contexto(req, res);
    if (!dados) return;
    const { viagem, rota } = dados;
    if (!rota.ativa || viagem.status !== 'em_andamento' || viagem.data !== hoje()) {
      return res.status(409).json({ message: 'O GPS exige uma rota ativa e uma viagem de hoje em andamento.' });
    }
    const erros = validarLocalizacao(req.body);
    if (Object.keys(erros).length) {
      return res.status(400).json({ message: 'Localização inválida.', erros });
    }
    // O horário é sempre atribuído pelo banco. Não se aceita um relógio enviado pelo cliente.
    const localizacao = await Monitoramento.registrarLocalizacao(viagem.id, req.body);
    return res.status(201).json({ localizacao });
  },

  async ultima(req, res) {
    res.set('Cache-Control', 'no-store');
    const dados = await contexto(req, res);
    if (!dados) return;
    const localizacao = await Monitoramento.ultimaLocalizacao(dados.viagem.id);
    return res.json(montarMonitoramento(
      dados.rota.ativa ? dados.viagem : { ...dados.viagem, status: 'cancelada' }, localizacao
    ));
  },
};
