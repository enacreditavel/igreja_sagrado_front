# Fluxo de versionamento do App Igreja

O Backend e o Frontend têm repositórios próprios. Use o mesmo identificador de tarefa nas branches e vincule os PRs quando a mudança exigir atualização nos dois componentes.

| Branch | Uso |
| --- | --- |
| `main` | Código aprovado para gerar uma versão de produção. |
| `develop` | Integração do trabalho em desenvolvimento. |
| `feature/*` | Mudança isolada criada a partir de `develop`. |
| `release/*` | Candidato a release criado de `develop` para validação final. |
| `hotfix/*` | Correção urgente criada de `main` e integrada de volta a `main` e `develop`. |

## Rotina de desenvolvimento

1. Atualize `develop`, crie a branch `feature/`, trabalhe e valide no DEV.
2. Envie a branch e abra PR para `develop`. Registre testes e dependências entre os projetos.
3. Crie `release/` a partir de `develop` quando o conjunto estiver pronto. Valide os dois projetos com versões compatíveis e resolva pendências na release.
4. Integre a release em `main` e realimente `develop` com eventuais correções. Use a mesma tag coordenada nos dois repositórios e registre os dois SHAs.

## Preparação de produção

- Frontend. Execute `npm ci` e `npm run build`. Gere a pasta `dist` a partir do commit aprovado e sirva-a pelo gateway de produção já existente.
- Backend. Use Java 21 e `./mvnw clean verify` (no Windows, `.\mvnw.cmd clean verify`). Use o JAR resultante com o perfil normal de produção. Teste migrações MySQL em uma cópia descartável antes de aplicar na base real.
- A versão em `main` não implanta automaticamente. Antes da implantação, confira a combinação dos dois commits, faça backup do MySQL e planeje a janela para migrações. Após o deploy, valide a tela e a API pelo domínio.
- DEV usa as portas 5173 e 8081 com H2 e regras de teste restritas ao perfil local. Produção usa 4173 e 8080 e o MySQL. Mantenha `.env`, credenciais, banco local, dependências, artefatos e logs fora do Git.

A convenção é operacional com Git padrão. As chaves `gitflow.branch.*` e `gitflow.prefix.*` configuradas localmente também documentam os nomes para quem usar a extensão git-flow.
