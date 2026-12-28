# Achados do Thomás

Vitrine de produtos do Mercado Livre com links de afiliado. Site estático em HTML, CSS e JavaScript, sem dependências para instalar, sem carrinho e sem pagamento. Precisa só do Node 22 ou mais novo.

**Situação:** versão comercial com cinco produtos, links de afiliado e desenhos próprios sinalizados como ilustração. Os preços mostram a data de conferência e saem da tela depois de 7 dias, até serem conferidos de novo.

## Ver no computador

```bash
node ferramentas/servir.mjs
```

Abra http://127.0.0.1:4816. A prévia mostra os rascunhos e se refaz quando você salva um arquivo (recarregue a página). Para ver só o que iria ao ar, use `node ferramentas/servir.mjs --publico` e abra http://127.0.0.1:4818.

## Mudar os produtos

Tudo fica em `dados/produtos.json`. Cada produto é um bloco entre `{ }`.

| Quero | Faça |
|---|---|
| Adicionar | Copie um bloco, cole e troque o `id` (sem acento nem espaço; ele vira o endereço da página) |
| Publicar | Preencha link, resumo e foto (ou `"usarIlustracao": true`) e troque `"status"` para `"publicado"` |
| Destacar no topo | `"destaque": true` (aparecem os três primeiros da lista) |
| Trocar o link | Cole o novo em `"linkAfiliado"` |
| Tirar do ar | `"status": "rascunho"`, ou apague o bloco |

Exemplo de campos preenchidos (valores fictícios):

```json
"status": "publicado",
"linkAfiliado": "https://mercadolivre.com/sec/SEU-CODIGO",
"preco": 129.90,
"precoAnterior": 159.90,
"descontoConfirmado": true,
"precoVerificadoEm": "2026-12-28",
"foto": {
  "arquivo": "mochila-preta.jpg",
  "origem": "Foto minha, tirada em 28/12/2026",
  "alt": "Mochila preta com dois bolsos na frente",
  "licencaConfirmada": true
}
```

- **Link:** gere na central de afiliados do Mercado Livre e cole inteiro. O site não altera, encurta nem acrescenta nada.
- **Preço:** é opcional. Sem ele, aparece “Preço no Mercado Livre”. Com ele, a data de conferência é obrigatória, e depois de 7 dias o valor some até você conferir de novo (o prazo fica em `dados/site.json`).
- **Desconto:** só aparece com `precoAnterior` e `"descontoConfirmado": true`.
- **Foto:** ponha o arquivo em `fotos/`, de preferência quadrado, com até 1200 px e 400 KB. Em `origem`, anote de onde veio e quem autorizou. Só marque `"licencaConfirmada": true` com autorização de verdade; sem isso o produto não pode ser publicado. Uma foto de anúncio pertence ao vendedor; confira o que o programa de afiliados permite usar.
- **Palavras extras para a busca** (opcional): `"palavras": ["bolsa", "escola"]`.

Sem foto autorizada, dá para publicar com o desenho de `origem/ilustracoes/`: use `"foto": null` e `"usarIlustracao": true`. Ele aparece com a frase “Ilustração, não é a foto”.

Se algo estiver errado, o gerador para e diz em português qual produto e qual campo corrigir. Com erro, nada vai ao ar.

Nome, endereço, aviso de comissão, categorias e contatos ficam em `dados/site.json`.

**Contatos** (rodapé de todas as páginas; o que ficar vazio não aparece no site público):

- `whatsapp`: só números, com 55 e DDD. O número fica visível para qualquer pessoa.
- `instagram`: `https://www.instagram.com/seu.perfil/`
- `mercadoLivre`: endereço público do seu perfil. **Nunca coloque e-mail de login ou senha** em nenhum arquivo daqui.

## Publicar no GitHub Pages (grátis)

O site pronto fica na pasta `docs/`. Nada vai ao ar sozinho.

1. O repositório precisa ser **público**: no plano grátis, o Pages não funciona em repositório privado. O histórico inteiro também fica visível.
2. Confira `"url"` em `dados/site.json`. Se o nome do repositório ou o usuário mudar, ajuste e gere de novo.
3. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/docs`.

Depois de mudar um produto, gere o site e envie a pasta `docs/` junto:

```bash
node ferramentas/gerar.mjs --docs
```

**Atualização automática (opcional):** copie `publicacao/publicar.yml.modelo` para `.github/workflows/publicar.yml` e, em Settings → Pages, troque a origem para **GitHub Actions**. Aí basta editar `dados/produtos.json` pelo site do GitHub.

**Google:** cadastre o endereço no Search Console e envie `sitemap.xml`. O Google só lê o `robots.txt` da raiz do domínio; em `usuario.github.io/achados-do-thomas/` o arquivo existe, mas só passa a valer se você usar um domínio próprio.

## Testes

```bash
node --test
```

Cobre: link de afiliado idêntico ao do JSON, rascunhos fora do site público, preço e desconto, links internos, compartilhamento, Open Graph e sitemap.

Para a responsividade, abra a prévia e entre em http://127.0.0.1:4816/testes/responsividade. A página abre todas as telas em sete larguras, de 320 a 1920 px, e procura rolagem lateral, texto estourando, botões pequenos e imagens quebradas.

O que os testes não veem: se o anúncio ainda existe, se o preço mudou e se a comissão está sendo contada. Clique em cada link depois de publicar e confira na central de afiliados.

## Pastas

```
dados/        produtos e configurações (é aqui que você mexe)
fotos/        fotos dos produtos
origem/       estilo, script, fonte Archivo (licença OFL), ícones e desenhos provisórios
ferramentas/  gerador, validador, prévia e modelo da imagem de compartilhamento
testes/       testes automáticos
publicacao/   modelo da atualização automática (desligado)
docs/         site pronto para o GitHub Pages (gerado, não edite)
publico/      site pronto, para conferir aqui (gerado, não edite)
previa/       site com rascunhos (gerado, não edite)
```
