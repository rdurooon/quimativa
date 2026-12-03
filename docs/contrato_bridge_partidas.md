# Contrato da bridge — Histórico de partidas

Implementação: `backend/api/partida.py` → `backend/partidas/servico.py`.
Mesmo envelope das funções de questões: `{ ok: true, dados }` ou
`{ ok: false, erro: { codigo, mensagem, detalhes: [{ campo, mensagem }] } }`.

## Como funciona

As regras do jogo (pontos, vidas, tempo, correção) **continuam na tela**. O backend
apenas registra:

```
início da partida  → partidas_iniciar(...)            → guarda { id } da partida
fim da partida     → partidas_finalizar(id, resumo)    → backend calcula a colocação
saiu no meio       → partidas_abandonar(id, resumo?)   → fica como "abandonada"
app fechou no meio → (automático ao abrir o app)       → fica como "abandonada"
```

- **Só equipes são guardadas.** Não envie nomes de alunos (o backend recusa); envie
  apenas a quantidade (`members_count`).
- Cada turno com `question_id` ganha uma **cópia da questão** no histórico, feita pelo
  backend. A tela não precisa mandar enunciado nem gabarito.

## Funções

| Função | Parâmetros | Retorno (`dados`) | Erros |
|---|---|---|---|
| `partidas_metadados()` | — | `{ modes, statuses, results }` (valor + nome em português) | — |
| `partidas_iniciar(dados)` | objeto "início" | partida (`status: 'in_progress'`) | `dados_invalidos` |
| `partidas_finalizar(id, resumo)` | id + objeto "resumo" com **todas** as equipes | partida completa (`finished`) | `nao_encontrado`, `nao_permitido` (já encerrada), `dados_invalidos` |
| `partidas_abandonar(id, resumo?)` | id + resumo parcial opcional | partida completa (`abandoned`) | `nao_encontrado`, `nao_permitido`, `dados_invalidos` |
| `partidas_listar(filtros?)` | `{ status, mode, limite (1–200), deslocamento }` | `{ items: [partida sem turnos], total, limite, deslocamento }` | `dados_invalidos` |
| `partidas_obter(id)` | id | partida completa (com `turns`) | `nao_encontrado` |
| `partidas_remover(id)` | id | `{ id }` | `nao_encontrado`, `nao_permitido` (em andamento) |

Valores: `mode` = `quick` | `configured`; `status` = `in_progress` | `finished` | `abandoned`;
`result` = `correct` | `wrong` | `timeout`.

### Início

```js
{
  mode: 'quick',                                   // opcional, padrão 'quick'
  settings: { difficulty: 1, time: 20, extra_time: 25, lives: 3 },  // livre, fica registrado
  teams: [                                          // 2 a 4, NA ORDEM DE JOGADA
    { name: 'B', members_count: 3 },
    { name: 'C', members_count: 2 },
    { name: 'A', members_count: 3 },
  ],
}
```

### Resumo (finalizar / abandonar)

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
Se qualquer item do resumo estiver errado, **nada é gravado** e a partida continua
"em andamento" (pode corrigir e reenviar).

### Objeto "partida"

```js
{
  id, mode, mode_name, status, status_name, settings, rounds_played,
  started_at, finished_at, duration_seconds,
  teams: [{ id, name, turn_order, members_count, points, lives, best_streak, placement, eliminated }],
  winners: ['A'],                 // equipes em 1º (vazio se não finalizada)
  turns_count: 5,
  // somente em finalizar / abandonar / obter:
  turns: [{ turn_number, round, team, minigame_type, minigame_name, question_id,
            question: { statement, minigame_type, difficulty, source_type, package, payload } | null,
            result, result_name, points, time_limit, time_spent_ms, answer }],
}
```

## Integração com a partida rápida atual (`QuickGameView.vue`)

| Momento na tela | Chamada |
|---|---|
| `comecarPartida()` | `partidas_iniciar({ settings, teams: ordem.map(letra => ({ name: letra, members_count })) })` e guardar `id` |
| `registrarResultado(acertou)` / tempo esgotado | acrescentar um item em uma lista local `turnos` (`round: rodada + 1`) |
| `etapa = 'resultado'` | `partidas_finalizar(id, { teams, turns: turnos })` |
| `voltar()` / `voltarParaInscricao()` com partida em andamento | `partidas_abandonar(id, { teams, turns: turnos })` |

Se a chamada falhar, a partida pode continuar normalmente: o histórico não deve
travar o jogo (basta registrar o erro no console).
