const { Router } = require('express');
const autenticar = require('../middlewares/autenticar');
const permitir = require('../middlewares/permitir');
const HealthController = require('../controllers/HealthController');
const AuthController = require('../controllers/AuthController');
const UsuarioController = require('../controllers/UsuarioController');
const AvisoController = require('../controllers/AvisoController');
const PassageiroController = require('../controllers/PassageiroController');
const RotaPainelController = require('../controllers/RotaPainelController');
const CheckInController = require('../controllers/CheckInController');
const ViagemController = require('../controllers/ViagemController');
const RotaController = require('../controllers/RotaController');
const DashboardController = require('../controllers/DashboardController');
const LocalizacaoController = require('../controllers/LocalizacaoController');

const routes = Router();

routes.get('/health', HealthController.show);

// Autenticação (públicas, exceto /auth/eu)
routes.post('/auth/cadastro', AuthController.cadastrar);
routes.post('/auth/login', AuthController.login);
routes.get('/auth/eu', autenticar, AuthController.eu);

// Usuários
routes.post(
  '/usuarios/organizadores',
  autenticar,
  permitir('organizador'),
  UsuarioController.cadastrarOrganizador
);

// Avisos
routes.post('/avisos', autenticar, permitir('organizador'), AvisoController.criar);
routes.get('/avisos', autenticar, AvisoController.listar);

// Painel do organizador
routes.get('/passageiros/rotas', autenticar, permitir('organizador'), RotaPainelController.listar);
routes.get('/passageiros', autenticar, permitir('organizador'), PassageiroController.listar);

// Check-in do aluno
routes.post('/checkins/validar', autenticar, permitir('aluno'), CheckInController.validar);
routes.post('/checkins/presenca', autenticar, permitir('aluno'), CheckInController.registrarPresenca);

// Viagens do dia (organizador)
routes.get('/viagens/hoje', autenticar, permitir('organizador'), ViagemController.listarHoje);
routes.post('/viagens', autenticar, permitir('organizador'), ViagemController.iniciar);

// Rotas
routes.post('/rotas', autenticar, permitir('organizador'), RotaController.criar);

// Dashboard e GPS (Pessoa D). Os controllers também verificam o vínculo com a rota.
routes.get('/dashboard/rotas', autenticar, permitir('aluno', 'organizador'), DashboardController.rotas);
routes.get('/dashboard', autenticar, permitir('aluno', 'organizador'), DashboardController.mostrar);
routes.get('/viagens/:viagemId/localizacao', autenticar, permitir('aluno', 'organizador'), LocalizacaoController.ultima);
routes.post('/viagens/:viagemId/localizacao', autenticar, permitir('organizador'), LocalizacaoController.registrar);

module.exports = routes;
