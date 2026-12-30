# Frontend em Docker

O Dockerfile compila os fontes com Node.js 22 e `npm ci`. O runtime Nginx Alpine executa sem root na porta interna `8080`. A verificação de saúde da imagem usa `wget` em `GET /healthz`. O Compose pode usar `GET /api/auth/registration/organizations` para conferir também o proxy e a API.

O Compose do repositório Backend conecta os serviços `frontend`, `backend` e `db`. O frontend encaminha `/api` e `/api/…` para `backend:8080`, preservando caminho e query. O Nginx atualiza o endereço do serviço usando o DNS do Docker. O frontend não precisa de variáveis de ambiente. Configure credenciais e provedores no backend em tempo de execução.

O Compose publica a aplicação em `127.0.0.1:4173`. O Cloudflare Tunnel continua no host e usa essa origem HTTP. O desenvolvimento nativo segue com Vite na 5173 e API H2 na 8081.

## Build e teste local

Execute a partir da raiz do frontend. O teste estático usa uma porta temporária escolhida pelo Docker.

```powershell
docker build -t igreja-frontend:local .
docker run -d --rm --name igreja-front-smoke -p 127.0.0.1::8080 igreja-frontend:local
$origin = 'http://' + (docker port igreja-front-smoke 8080/tcp)
curl.exe -i "$origin/healthz"
curl.exe -i "$origin/perfil/gerenciar"
curl.exe -i "$origin/assets/nao-existe.js"
docker stop igreja-front-smoke
```

O healthcheck e a rota do SPA devem responder 200. Um arquivo ausente deve responder 404.

Para testar o proxy, use o Compose do Backend com uma instância de teste e confira `GET /api/v1/calendar/public/events`. Uma requisição API com falha recebe resposta da API ou erro 502 do proxy. A abertura direta de uma rota da interface usa `index.html`.

Referências técnicas. [Imagem Nginx sem root](https://github.com/nginx/docker-nginx-unprivileged) e [documentação de proxy do Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass).
