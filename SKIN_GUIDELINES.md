# NEXUS — regras permanentes para skins

A partir de v3.9.113, substituir a antiga meta de 20–25 artes: **somente duas skins feitas por IA por tipo de chapéu**, 24 no total, para as 12 categorias. Manter a Happy Face original de autoria humana em Players e preservar a Community e os chapéus nativos.

- Ler o nome e a descrição da função de cada chapéu antes de criar a arte. Referências: https://sploop.io/ e https://greasyfork.org/es/scripts/541381-best-advanced-hack-in-2025-sploop-io/code (descrições de 11 chapéus no catálogo).
- Estilo Happy Face: personagem visto de cima, rosto legível, contorno escuro grosso, cores planas, fundo transparente, duas mãozinhas redondas e direção frontal +X. Usar temas distintos coerentes com a função; não fazer apenas recolorações.
- SVG 256×256, com o rosto central e duas mãos pequenas, ajustadas individualmente à silhueta (raio de referência 17–18 e contorno 7). Evitar mãos soltas e projetadas além do rosto. Nunca reutilizar coordenadas fixas para todas as artes. Cada skin AI tem `worldFit` calibrado; `nxFitAiHat` preserva proporções e limita o retângulo desenhado ao espaço do chapéu nativo, também para recortes de sprites. Conferir encaixe com armas em movimento e não alterar o desenho humano original.
- Manter IDs estáveis, autorSource ai/players, favoritos e Community. Validar visualmente o jogo; não alterar a mecânica dos equipamentos.
- As antigas 99 artes de IA foram retiradas do catálogo e do código atual. IDs antigos podem permanecer no histórico Git e no relay para compatibilidade com instalações anteriores.

## Coleção atual

| Chapéu | Tema | Skins |
|---|---|---|
| Bush Hat | Camuflagem | Leaf Buddy / Mushroom Buddy |
| Berserker Gear | Dano corpo a corpo | Rage Bull / Knockout |
| Jungle Gear | Regeneração | Herbal Heart / Jungle Medic |
| Crystal Gear | Redução de dano | Amethyst Guard / Ice Guardian |
| Spike Gear | Reflexão de dano | Prickly Pal / Spike Shell |
| Immunity Gear | Vida extra | Heart Guard / Golden Shield |
| Boost Hat | Velocidade | Thunder Dash / Rocket Rush |
| Apple Hat | Maçãs melhores | Crimson Apple / Golden Apple |
| Scuba Gear | Velocidade no oceano | Bubble Diver / Octo Swim |
| Hood | Invisibilidade imóvel | Quiet Ghost / Shadow Ninja |
| Demolist | Destruição de construções | Wrecking Crew / Wall Breaker |
| Winter Hat | Tema de inverno | Cozy Knit / Frosty Friend |

### Renderização do corpo (v3.9.115)
As artes de IA são personagens completos. Quando o sprite do corpo local é identificado com segurança, substituí-lo pelo desenho completo na camada nativa; não acumular dois corpos ou quatro mãos. Emparelhar o desenho nativo do chapéu no mesmo quadro para evitar duplicação, em qualquer ordem. Nunca esconder armas, ferramentas, sprites desconhecidos, corpos de jogadores próximos ou a arte nativa quando a textura personalizada ainda não carregou. A Happy Face humana e a Community mantêm o renderizador anterior. Verificar no jogo a orientação e as animações de ataque.


### Camadas independentes (v3.9.116)
No jogo local, separar o rosto SVG das duas mãos decorativas (`data-nx-hands`). O catálogo e as prévias preservam o SVG completo. Substituir mãos nativas identificadas por sprites específicos no mesmo retângulo e transformação que o jogo usa, preservando a animação e a ferramenta. Nunca apagar sprites desconhecidos ou de propriedade ambígua. Corpos e chapéus confirmados não devem desenhar o rosto duas vezes no mesmo quadro. Se a mão for desenhada pelo motor sem sprite reconhecível, preservar a mão nativa e usar o diagnóstico `aiSkinLayers` para investigar; não prometer correção visual sem testar em partida. Happy Face e Community permanecem inalteradas.


### Consistência entre clientes (v3.9.119)
Usar as mesmas partes SVG, transformações nativas e regras de identificação para o jogador local e os usuários remotos que compartilham a skin. Emparelhar corpo/chapéu por ID de jogador e quadro, nunca por um único registro global. Respeitar o consentimento, a validade do peer e o chapéu equipado; em sobreposição ambígua ou textura ainda não carregada, manter o sprite nativo. A Happy Face e Community permanecem no caminho anterior. A consistência final requer teste com dois clientes atualizados na mesma sala.
