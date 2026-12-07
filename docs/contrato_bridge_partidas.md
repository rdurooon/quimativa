# Contrato da bridge — Histórico de partidas

Implementação: `backend/api/partida.py` → `backend/partidas/servico.py`.
Mesmo envelope das funções de questões: `{ ok: true, dados }` ou
`{ ok: false, erro: { codigo, mensagem, detalhes: [{ campo, mensagem }] } }`.

## Como funciona

O jogo usa as mesmas regras na tela. Na gravação incremental, o backend confere
a ordem, o gabarito, os pontos e o tempo, e deriva o estado das equipes:

```
início da partida  → partidas_iniciar({ id, ... })              → registra equipes e configurações
turno respondido   → partidas_registrar_turno(id, turno)         → confirma turno e estado das equipes
fim da partida     → partidas_finalizar(id, { turn_count, winner }) → calcula a colocação
saiu no meio       → partidas_abandonar(id, { turn_count })      → marca abandono voluntário
app fechou no meio → recuperação ao reabrir                     → registra a interrupção
```

- **Só equipes são guardadas.** Não envie nomes de alunos (o backend recusa); envie
  apenas a quantidade (`members_count`).
- A tela captura a versão recebida de `questoes_obter` ao disponibilizar a questão e
  envia a cópia junto com o turno concluído. A ordem das opções é a que o minijogo exibiu.
- A confirmação de cada turno só é enviada após o commit do SQLite. Após uma
  interrupção, os turnos confirmados ficam disponíveis no histórico. `finished_at`
  marca a detecção da interrupção em UTC, quando antes estava vazio.

## Funções

| Função | Parâmetros | Retorno (`dados`) | Erros |
|---|---|---|---|
| `partidas_metadados()` | — | `{ modes, statuses, results }` (valor + nome em português) | — |
| `partidas_iniciar(dados)` | objeto "início" | partida com equipes | `dados_invalidos` |
| `partidas_registrar_turno(id, turno)` | id e turno incremental | `{ turn_number }` confirmado | `nao_encontrado`, `nao_permitido`, `dados_invalidos` |
| `partidas_finalizar(id, resumo)` | id e total confirmado ou resumo legado | partida `finished`, com turnos no formato legado | `nao_encontrado`, `nao_permitido`, `dados_invalidos` |
| `partidas_abandonar(id, resumo?)` | id e total confirmado ou resumo legado opcional | partida `abandoned`, com turnos no formato legado | `nao_encontrado`, `nao_permitido`, `dados_invalidos` |
| `partidas_listar(filtros?)` | `{ status, mode, limite (1–200), deslocamento }` | `{ items: [partida sem turnos], total, limite, deslocamento }` | `dados_invalidos` |
| `partidas_obter(id)` | id | partida completa (com `turns`) | `nao_encontrado` |
| `partidas_obter_questao_turno(id, numero)` | id e número do turno | cópia da questão com `assets` | `nao_encontrado`, `dados_invalidos` |
| `partidas_remover(id)` | id | `{ id }` | `nao_encontrado`, `nao_permitido` (em andamento) |

Valores: `mode` = `quick` | `configured`; `status` = `in_progress` | `finished` | `abandoned`;
`result` = `correct` | `wrong` | `timeout`.

### Início

```js
{
  id: 'b44d094f-9042-40e0-bfa6-968dacba31bf',        // opcional, repita o mesmo UUID em uma nova tentativa
  mode: 'quick',                                   // opcional, padrão 'quick'
  settings: { dificuldade: 1, tempo: 20, vidas: 3, desafioSupremo: true, acertosDesafio: 10 },
  teams: [                                          // 2 a 4, NA ORDEM DE JOGADA
    { name: 'B', members_count: 3 },
    { name: 'C', members_count: 2 },
    { name: 'A', members_count: 3 },
  ],
}
```

As configurações conhecidas são opcionais e validadas quando presentes. As
chaves históricas `difficulty`, `time`, `extra_time` e `lives`, além de campos
adicionais, continuam aceitas. Os nomes dos alunos seguem fora da bridge.

### Turno incremental e encerramento

`partidas_registrar_turno` recebe os campos de um turno do resumo abaixo, mais
`turn_number` (começa em 1), `is_supreme` (opcional), `option_order` (IDs na ordem
exibida) e `question` (campos `statement`, `explanation`, `difficulty`,
`source_type`, `package`, `payload` e `assets`). Envie os SVGs referenciados pelo
payload em `assets`, como `{ id: { name, data_uri } }`. Vale o limite da biblioteca
de 2 MiB por SVG. O snapshot preserva o ID original mesmo quando a chave estrangeira
do turno se torna nula pela exclusão da questão.

O mesmo UUID no início e o mesmo `turn_number` no registro permitem repetir os
pedidos com os dados originais. Uma repetição com conteúdo diferente é rejeitada.
No encerramento incremental, envie `{ turn_count, winner }`. O backend usa os
turnos confirmados e devolve a confirmação inclusive quando o encerramento já
foi gravado. `winner` só aceita a equipe do último Desafio supremo vencido. Em
abandonos, envie `null` ou omita o campo. O limite de 1.000 turnos aplica-se
apenas ao lote do resumo legado.

No fim de uma partida incremental, a pontuação define a colocação. Em caso de
empate em pontos, a equipe que perdeu a última vida mais tarde fica à frente.
Equipes ainda ativas ficam à frente de eliminadas com a mesma pontuação e
dividem a colocação se continuarem empatadas. O Desafio Supremo mantém a vitória direta.

### Resumo legado (finalizar / abandonar)

```js
{
  teams: [                                          // finalizar: todas; abandonar: as que tiver
    { name: 'A', points: 210, lives: 2, best_streak: 2 },
  ],
  turns: [                                          // opcional, na ordem em que aconteceram
    { round: 1,                                     // rodada, COMEÇANDO EM 1
      team: 'A', minigame_type: 'identification',
      question_id: '5b0e…',                         // opcional (null se não houve questão)
      result: 'correct', points: 100,
      time_limit: 20, time_spent_ms: 8000,           // opcionais
      answer: 'A' },                                 // opcional: id ou lista de ids escolhidos
  ],
  rounds_played: 2,                                  // opcional (calculado pelos turnos)
  winner: 'A',                                       // opcional: venceu o Desafio supremo
}
```

Colocação: mais pontos = 1º; empate em pontos divide a colocação (1º, 1º, 3º).
Com `winner`, essa equipe fica sozinha em 1º, qualquer que seja a pontuação.
Se o resumo for rejeitado, a transação é desfeita. Clientes legados podem enviar
resumos parciais, placares sem turnos e turnos sem questão. Por compatibilidade,
esses placares não são recalculados. A validação de pontuação, vidas, sequência,
ordem e vitória direta se aplica ao fluxo incremental.

### Objeto "partida"

```js
{
  id, mode, mode_name, status, status_name, settings, rounds_played,
  started_at, finished_at, end_reason, duration_seconds,
  teams: [{ id, name, turn_order, members_count, points, lives, best_streak, current_streak, placement, eliminated }],
  winners: ['A'],                 // equipes em 1º (vazio se não finalizada)
  turns_count: 5,
  // em partidas_obter e nas respostas de encerramento pelo contrato legado:
  turns: [{ turn_number, round, team, minigame_type, minigame_name, question_id,
            question: { statement, minigame_type, difficulty, source_type, package, payload } | null,
            result, result_name, points, time_limit, time_spent_ms, answer }],
}
```

`end_reason` vale `completed`, `voluntary`, `interrupted` ou `null` em registros
anteriores e partidas em andamento. Uma falha antes do commit permanece como falha
da tentativa. Ela não altera a classificação nem cria um encerramento fictício.

## Visualização e compatibilidade

O popup consulta apenas a cópia e os SVGs do turno selecionado. O SQLite guarda
uma cópia de cada SVG por checksum em cada partida. Remover a partida também
remove suas cópias. Históricos gravados antes da atualização procuram apenas
as imagens referenciadas na biblioteca local. Imagens já excluídas e justificativas
que o histórico antigo não guardou não podem ser recuperadas com fidelidade.

O Vue reenvia somente operações ainda sem confirmação e usa o mesmo UUID e número
de turno. A fila vive na sessão do aplicativo. O aviso de falha oferece uma nova
tentativa mesmo depois de sair da tela de jogo. Em um fechamento inesperado,
o banco preserva o último estado confirmado.
