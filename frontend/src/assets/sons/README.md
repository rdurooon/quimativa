# Sons do Quimativa

Esta pasta contém os efeitos originais do Quimativa. Para substituir um efeito, use o mesmo nome da tabela. Use WAV PCM mono, 16 bits, 44,1 kHz como padrão. Ogg Vorbis também é aceito na interface e na partida. Mantenha os efeitos de abertura em WAV para a reprodução nativa pelo aplicativo Windows. Se as duas versões estiverem presentes, o aplicativo usa o WAV.

| Nome do arquivo (exemplo em WAV) | Como testar |
| --- | --- |
| `pergunta-pronta.wav` | Comece uma partida e aguarde a primeira pergunta ficar ativa. |
| `aviso-tempo.wav` | Deixe o cronômetro chegar à metade do tempo, como 10 s restantes num turno de 20 s. O tique começa baixo e ganha volume a cada segundo até 1 s. Responda durante a contagem para verificar que o tique para. |
| `tempo-esgotado.wav` | Deixe o cronômetro da pergunta chegar a zero. |
| `resposta-acerto.wav` | Complete corretamente uma pergunta. |
| `resposta-erro.wav` | Marque uma alternativa incorreta. |
| `roleta-equipe.wav` | Observe o ponteiro cruzar os setores durante o sorteio da primeira equipe. |
| `equipe-revelada.wav` | Aguarde o ponteiro parar na equipe escolhida. |
| `roleta-minigame.wav` | Observe os cartões passarem pelo marcador central. |
| `minigame-revelado.wav` | Aguarde a faixa parar no minigame escolhido. |
| `abertura-colisao.wav` | Ouça quando o frasco e o cronômetro se encontram na abertura, ou quando o título do Desafio supremo aterrissa. |
| `abertura-giro.wav` | Na mesma abertura, ouça os tiques durante a volta do ponteiro. |
| `clique.wav` | Use Iniciar, Partida rápida ou a confirmação de início da partida. |
| `selecao-parcial.wav` | Em associação ou ordenação, acerte a primeira parte de uma resposta com várias escolhas. |
| `resultado-final.wav` | Jogue até restar apenas uma equipe com vidas e aguarde a tela de resultado. |

### Teste local

1. Para testar com recarga automática, execute `npm run dev` na pasta `frontend`. Na raiz, com o ambiente Python do projeto ativo, defina `$env:QUIMATIVA_DEV = '1'` e execute `python -m backend.app`. Com o Vite desligado, o aplicativo abre o build local e mantém o diagnóstico das questões no terminal.
2. Após adicionar ou substituir arquivos, recarregue a página ou reabra a janela do aplicativo. Confirme o início da partida para liberar o áudio e siga a tabela.
3. Execute `npm run build` em `frontend` e teste também com o aplicativo usando o build local. Na raiz, use `$env:QUIMATIVA_DEV = '0'; python -m backend.app`. Os sons são incluídos pelo Vite e ficam disponíveis offline.

Também vale testar uma resposta pelo teclado, sair da pergunta durante a contagem e deixar a justificativa expirar. O som de resposta deve funcionar com teclado, e a justificativa deve permanecer silenciosa.

### Arquivos no Git

Versione os efeitos finais que o app usa, em WAV ou OGG, junto com os créditos. Inclua apenas arquivos próprios ou cuja licença permita redistribuição. Registre aqui o nome do arquivo, o autor, o link da fonte e a licença de cada efeito incorporado.

### Créditos

Os arquivos WAV foram sintetizados para o Quimativa com osciladores e envelopes digitais, sem amostras ou gravações de terceiros.

Adicione uma entrada para cada efeito de terceiros quando ele for incorporado.
