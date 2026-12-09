# Quimativa

**Versão V1.0.0a**

**Química orgânica em equipe.** Observe uma molécula, discuta a resposta e descubra por que ela está certa. O Quimativa é um jogo educativo para Windows voltado a estudantes e professores, com **200 questões em português** e **seis minigames**.

[Ver versões para Windows](https://github.com/rdurooon/quimativa/releases) · [Como jogar](#como-jogar) · [Como usar em aula](#como-usar-em-aula)

![Menu do Quimativa com acesso ao banco de questões, ao histórico, ao tutorial e às partidas](docs/imagens/menu.png)

## Como começar

1. Abra a página de [versões do Quimativa](https://github.com/rdurooon/quimativa/releases) e escolha uma versão que ofereça o executável para Windows.
2. Abra o arquivo `Quimativa.exe` e selecione **Iniciar**.
3. Escolha **Tutorial** para conhecer o jogo, **Banco de questões** para estudar no seu ritmo ou **Iniciar partida rápida** para jogar em equipe.

O aplicativo funciona localmente. Você pode jogar e consultar as questões mesmo sem conexão, depois de baixar o aplicativo.

## Como jogar

Inscreva de **duas a quatro equipes**. A partida sorteia quem começa e apresenta um minigame por turno. As equipes podem discutir antes de responder com o mouse ou com as teclas **1 a 4**.

Acertos rendem pontos, e sequências de acertos aumentam a pontuação. Um erro ou o tempo esgotado custa uma vida. Após a resposta, a justificativa explica a estrutura ou o grupo funcional. O **Histórico de partidas** guarda o placar e permite rever as questões jogadas.

![Demonstração de um turno, da escolha da alternativa até a justificativa](docs/imagens/turno.gif)

| Minigame | O que você faz |
| --- | --- |
| **Identificação de função orgânica** | Reconhece a função do grupo destacado em uma molécula. |
| **Encontre a diferença** | Compara estruturas e escolhe a que atende ao enunciado. |
| **Associação de cartas** | Encontra o par que relaciona corretamente uma estrutura a uma função ou característica. |
| **Análise molecular** | Examina carbonos, ligações, anéis e grupos para descrever a estrutura. |
| **Qual molécula pertence à função?** | Escolhe a molécula que apresenta a função indicada. |
| **Ordem das funções** | Seleciona as estruturas na sequência solicitada. |

## Para estudar

Use o **Banco de questões** para pesquisar um assunto, abrir uma questão e conferir o gabarito. Tente formular sua resposta antes de ler a justificativa. O pacote Questões-base cobre leitura de fórmulas em bastão, funções orgânicas, cadeias, isomeria e outros tópicos de química orgânica.

![Demonstração de uma busca por hibridação e da abertura da prévia no banco](docs/imagens/busca.gif)

## Como usar em aula

- **Para uma revisão rápida**, projete o jogo, abra uma questão de treino e peça que as equipes expliquem o que observaram na molécula.
- **Para uma atividade em grupo**, use **Configurar partida** para ajustar dificuldade, tempo, vidas, ordem das equipes e Desafio Supremo. A dificuldade escolhida orienta a proporção de questões de cada nível.
- **Para dar espaço à discussão**, configure o avanço manual das justificativas. Isso deixa o professor decidir quando passar para o próximo turno.
- **Para preparar seu próprio material**, crie um pacote local no banco. Você pode escrever questões, aproveitar as estruturas da biblioteca e importar arquivos SVG. Na partida, o sorteio consulta o banco inteiro.
- **Para projetar**, experimente a tela cheia, textos maiores, alto contraste e movimento reduzido nas configurações.

![Questão no tema padrão, com o grupo funcional destacado e o placar das equipes](docs/imagens/partida.png)

## Para quem quer desenvolver

### Tecnologias

| Parte do aplicativo | Tecnologias e responsabilidades |
| --- | --- |
| Interface | **JavaScript, HTML e CSS** com **Vue 3**. O Vue Router navega entre a abertura, o menu e as telas de jogo. O Vite compila a interface e inclui recursos como fontes e áudios. |
| Aplicativo desktop | **Python 3.12** e **PyWebView**. Uma janela Windows executa a interface. O JavaScript chama funções Python para consultar o banco, registrar turnos e salvar preferências. |
| Dados locais | **SQLite** guarda questões, pacotes, partidas e preferências. O **SQLAlchemy** gerencia o acesso ao banco, o **Alembic** aplica as migrações e o **Pydantic** valida os dados recebidos. |
| Conteúdo e distribuição | **JSON** descreve enunciados, gabaritos e referências às estruturas. As moléculas usam **SVG** para manter a nitidez em tamanhos diferentes. O **PyInstaller** empacota o programa e seus recursos para Windows. |

### Como o aplicativo trabalha

- **Banco de questões.** Na abertura, o aplicativo confere a versão do manifesto Questões-base e importa as atualizações disponíveis. Cada minigame tem um formato próprio de resposta, como uma alternativa, um par de cartas ou uma sequência. O importador valida esses formatos, os arquivos SVG e as regiões destacadas.
- **Fluxo da partida.** A interface conduz inscrição, sorteio, cronômetro, resposta e justificativa. O backend confere o resultado, a pontuação e a ordem dos turnos antes de gravá-los no SQLite. Cada turno confirmado leva uma cópia da pergunta e dos SVGs exibidos, para a revisão posterior pelo histórico.
- **Trabalho com mudanças.** Mudanças de interface podem ser verificadas com **Vitest**, **Vue Test Utils** e **jsdom**. O **pytest** cobre as regras de partida, o banco, a importação e a comunicação com o aplicativo. Para alterações na experiência de jogo ou no conteúdo, os testes podem ser complementados com uma partida desktop usando um banco isolado.

### Executar e verificar

Para executar a partir do código-fonte no Windows, instale Python 3.12 e Node.js com npm. Na raiz do repositório, execute no PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
Push-Location frontend
npm.cmd ci
npm.cmd run build
Pop-Location
.\.venv\Scripts\python.exe -m backend.app
```

Para rodar os testes a partir da raiz:

```powershell
.\.venv\Scripts\python.exe -m pytest
Push-Location frontend
npm.cmd run test:run
Pop-Location
```

Para desenvolver com recarregamento automático, rode `npm.cmd run dev` em `frontend`. Em outro PowerShell, na raiz, defina `$env:QUIMATIVA_DEV = "1"` antes de iniciar `.\.venv\Scripts\python.exe -m backend.app`. Para experimentar com dados separados, defina também `QUIMATIVA_DATA_DIR` apontando para uma pasta de teste antes de abrir o aplicativo.

Para empacotar o executável, compile o frontend e execute `.\.venv\Scripts\python.exe -m PyInstaller Quimativa.spec`. O executável será gerado em `dist\Quimativa.exe`.

Para relatar um problema ou sugerir uma melhoria, use a [página de issues](https://github.com/rdurooon/quimativa/issues).
