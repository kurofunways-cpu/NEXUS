# NEXUS

Userscript para Sploop.io.

## Instalar ou atualizar

[**Instalar / atualizar NEXUS**](https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js?v=3.9.171)

Este é o link permanente do script completo na branch `main`. Abra-o no navegador com um gerenciador de userscripts instalado.

**Se aparecerem duas instalações**, desative `Sploop.io All-in-One` no painel do Tampermonkey, deixe ativa apenas a versão mais recente de `NEXUS for Sploop.io` e recarregue as abas do jogo. As duas versões usam as mesmas preferências no mesmo navegador e endereço do jogo.

Desde a 3.9.171, o NEXUS interrompe a própria inicialização ao detectar uma cópia já ativa na página. Se uma versão antiga iniciar depois, ela ainda pode causar conflitos. O aviso na página ajuda a identificar esse caso. Fechar o aviso não desativa nenhum script.

- [Metadados de atualização automática](https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.meta.js)
- [Histórico de alterações](https://github.com/kurofunways-cpu/NEXUS/commits/main/)
- [Repositório](https://github.com/kurofunways-cpu/NEXUS)

## Loja NEXUS

Em Configurações → Loja NEXUS, escolha Chapéus, Acessórios ou Costas. Pesquise pelo nome em português ou inglês ou por número, toque em um item para ver a prévia e escolha Equipar. Cada categoria tem um espaço. Desequipar restaura o visual original daquele espaço. Redefinir limpa os três. A combinação fica salva neste navegador.

A loja usa as imagens do próprio Sploop.io. Só muda a aparência no NEXUS. Não compra itens, altera o inventário, concede bônus nem muda os equipamentos reais. O chapéu da loja tem prioridade visual sobre Skins de chapéus. Retire-o para voltar a ver as skins salvas. A prévia usa um corpo padrão e alguns chapéus podem cobrir acessórios.

Para compartilhar, os dois jogadores precisam do NEXUS 3.9.170 ou posterior, na mesma sala, com NEXUS Peers ativo em Automação. Ativar Peers também compartilha a posição no jogo. O NEXUS mantém a aparência original quando a identificação é ambígua, a imagem falha ou o jogador real usa Bush Hat ou Hood. Usuários bloqueados identificados não exibem a combinação. Clientes antigos ignoram combinações novas.

### Validação local

Com Node.js, Playwright e Chromium instalados, execute `node --test tests/*.test.cjs`. Defina `CHROMIUM_PATH` para usar um executável local. Os testes simulam instalações duplicadas e usam imagens simuladas, contextos de navegador separados e o código de mensagens do Worker local. Uma partida com dois clientes continua sendo a verificação final de posicionamento e sincronização ao vivo.

## Orientações para continuar o desenvolvimento em novos chats

- Consultar este repositório e os commits recentes antes de modificar o projeto.
- Pesquisar na internet documentação e soluções antes de implementar funcionalidades ou corrigir problemas.
- Preservar as configurações existentes e priorizar compatibilidade com PC e celular (especialmente RedMagic 9S Pro).
- Manter `@name NEXUS for Sploop.io` e `@namespace sploop.local.aio` nas atualizações para evitar instalações duplicadas.
- Validar as alterações, atualizar as versões em `NEXUS.user.js` e `NEXUS.meta.js` quando houver uma nova versão do script, e informar se é necessário atualizar a Cloudflare.
- **Regra obrigatória para todos os chats, inclusive novos:** consultar a versão atual em `NEXUS.meta.js` e sempre enviar o link no formato `https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js?v=VERSAO_ATUAL`, substituindo VERSAO_ATUAL pelo número real (exemplo: `https://github.com/kurofunways-cpu/NEXUS/raw/refs/heads/main/NEXUS.user.js?v=3.9.107`). O usuário confirmou que o parâmetro de versão resolveu o problema recorrente de o Tampermonkey oferecer Reinstalar em vez de Atualizar. Nunca enviar o link sem `?v=`, nem substituir por raw.githubusercontent.com, /blob/ ou anexos temporários. Fazer isso desde a primeira resposta que inclua um link de atualização, sem esperar o usuário reclamar. Não é necessário registrar cada atualização neste README.
- Distinguir testes simulados de testes realizados no jogo real.

A versão atual deve ser consultada em `NEXUS.meta.js`.

### Atualização manual

Se o gerenciador oferecer Reinstalar em vez de Atualizar, conferir a versão instalada no painel e usar a função de verificar atualizações do gerenciador. Sempre incluir a versão atual como parâmetro `?v=` no link enviado ao usuário, para evitar o cache observado; o `@updateURL` aponta para os metadados e o `@downloadURL` para o script completo, ambos no formato GitHub `/raw/refs/heads/main/`.

## Criação de skins

Consultar [SKIN_GUIDELINES.md](SKIN_GUIDELINES.md) em todos os novos chats sobre arte. As skins próprias do NEXUS devem sempre ter duas mãozinhas redondas no estilo Happy Face.

## Skid — fidelidade aos scripts originais

Em todos os novos chats, preservar literalmente os renderizadores, partículas, gradientes, cores, tamanhos, opacidades, velocidades, áudio e camadas de **todas** as opções visuais do script original. Não reinterpretar, modernizar ou substituir por uma aproximação. Para lmao, a referência é o arquivo original `message.txt` (lmao 99.9) fornecido pelo usuário. O NEXUS integra apenas os controles, as preferências salvas, o ciclo de inicialização e a leitura de pacotes já existente; não importa automações, alterações de texturas, falsificação de eventos ou outro WebSocket. A aparência do menu de configuração continua a do NEXUS. As opções permanecem opt-in e as preferências existentes são preservadas.

### Primeiro uso — NEXUS peers (v3.9.112)

Novos usuários têm os dois interruptores de peers ativados ao aceitar o aviso inicial com OK, que informa o compartilhamento público de posição e cosméticos, inclusive em segundo plano. Fechar o aviso sem aceitar mantém ambos desligados. Preferências anteriores são preservadas. Os padrões globais de outras opções continuam a ser aplicados automaticamente; o botão de publicação fica no Secret, sem botão manual no Game HUD.

### Fluxo de correções
Em todos os novos chats, ao receber um relato de problema ou pedido de alteração do NEXUS, pesquisar na internet, inspecionar o código, implementar e testar a correção, publicar no GitHub na mesma resposta (se as ferramentas e os testes permitirem), aumentar as versões e entregar o link com `?v=VERSAO_ATUAL`. Não responder somente com uma explicação ou pedir uma confirmação desnecessária. Informar testes realizados, limitações e necessidade de redeploy do Worker.
