# Frontend da Área Pastoral Sagrado Coração de Jesus

O portal usa React, TypeScript e Vite. O login abre a tela de verificação em `/sessao` e mantém a sessão ao recarregar a aba. A tela consulta `GET /api/auth/me` e mostra o usuário, o ID e as permissões. Também pode ser aberta diretamente, com login na própria tela.

**Criar conta** (`/criar-conta`) e o cadastro administrativo usam o mesmo formulário de endereço e participação opcional. No primeiro login de uma conta sem contato verificado, a pessoa escolhe um canal disponível, confirma o código e entra no portal.

Superusuários com as capacidades correspondentes podem editar o catálogo em **Gerenciar organizações** (`/organizacoes`) e apagar contas elegíveis em **Gerenciar usuários**. A exclusão exige o nome de usuário escolhido e a senha do próprio operador.

Na tela de sessão, **Solicitações e notificações** (`/solicitacoes`) mostra os pedidos no escopo da conta. Aprovar uma solicitação ativa somente o vínculo com a organização correspondente. A tela atualiza a lista após a aprovação e enquanto permanece aberta.

Em **Gerenciar usuários** (`/usuarios`), o cadastro aceita várias organizações opcionais. Cada seleção gera uma solicitação independente. Administradores e superusuários podem atribuir cargos em vínculos ativos. A atribuição do perfil paroquial de administrador é exclusiva de superusuários. Em **Gerenciar perfis** (`/perfis`), o perfil interno **ADMIN** permanece protegido.

Ao redefinir a própria senha, o administrador volta ao login.

## Desenvolvimento

Com a API iniciada em `http://localhost:8080`, execute em PowerShell:

```powershell
Set-Location 'C:\enalab\igreja\front'
npm.cmd ci
npm.cmd run dev
```

Abra [http://localhost:5173](http://localhost:5173). Para testar no celular na mesma rede, execute `npm.cmd run dev -- --host 0.0.0.0` e abra o endereço de rede exibido pelo Vite. O Vite encaminha as requisições de `/api` para o backend local.

## Build

Execute `npm.cmd run build` para gerar `dist`. Ao publicar, sirva os arquivos estáticos, configure `/sessao`, `/criar-conta`, `/usuarios`, `/perfis`, `/solicitacoes` e `/organizacoes` para servir `index.html` e encaminhe `/api` para o backend na mesma origem, via HTTPS.

## Docker

Consulte [Frontend em Docker](docs/docker.md) para build, teste local e integração com o Compose do Backend.
