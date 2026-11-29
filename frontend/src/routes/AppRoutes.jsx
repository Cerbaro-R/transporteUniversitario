import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from '../components/Layout'
import Avisos from '../pages/Avisos'
import Cadastro from '../pages/Cadastro'
import Home from '../pages/Home'
import Login from '../pages/Login'
import NaoEncontrada from '../pages/NaoEncontrada'
import NovoOrganizador from '../pages/NovoOrganizador'
import Passageiros from '../pages/Passageiros'
import { RotaPrivada, SomenteVisitante } from './guards'
import CheckIn from '../pages/CheckIn'
import CadastroRota from '../pages/CadastroRotas'

export default function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Públicas */}
        <Route path="/login" element={<SomenteVisitante><Login /></SomenteVisitante>} />
        <Route path="/cadastro" element={<SomenteVisitante><Cadastro /></SomenteVisitante>} />

        {/* Logado: tudo aqui dentro aparece com o menu (Layout).
            Novas telas entram como <Route> filhas. Para restringir a um perfil,
            envolva o element com <RotaPrivada perfis={[...]}>. */}
        <Route element={<RotaPrivada><Layout /></RotaPrivada>}>
          <Route index element={<Home />} />
          <Route
            path="organizadores/novo"
            element={<RotaPrivada perfis={['organizador']}><NovoOrganizador /></RotaPrivada>}
          />
          <Route
            path="avisos"
            element={<RotaPrivada perfis={['organizador']}><Avisos /></RotaPrivada>}
          />
          <Route
            path="passageiros"
            element={<RotaPrivada perfis={['organizador']}><Passageiros /></RotaPrivada>}
          />
          <Route
            path="check-in"
            element={<RotaPrivada perfis={['aluno']}><CheckIn /></RotaPrivada>}
          />
          <Route
            path="rotas/novo"
            element={<RotaPrivada perfis={['organizador']}><CadastroRota /></RotaPrivada>}
          />
          <Route path="*" element={<NaoEncontrada />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
